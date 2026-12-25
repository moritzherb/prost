import { useEffect, useRef, useState } from 'react';
import BigButton from '../components/BigButton';
import Dice, { fill } from '../components/Dice';
import Sheet from '../components/Sheet';
import { t } from '../i18n';
import { reducedMotion } from '../lib/cardFly';
import { buzz, sfx } from '../lib/fx';
import { CloudError } from '../net/cloud';
import { adsHere, collectRewards, confirmation, fetchWaiting, oddsText, openTicket, playAd, type AdTicket, type Waiting, type WaitingReward } from './ads';
import { balanceIs } from './coins';
import Wheel from './Wheel';

/** choose: both ways open. spinning, watching, confirming: the ad's steps. won, collected: paid. */
type Phase = 'choose' | 'collecting' | 'opening' | 'spinning' | 'watching' | 'confirming' | 'won' | 'collected';

const COUNT_MS = 900;
/** The wheel stops after 4.2 s (.wheel-disc); this is for a phone that never says so. */
const SPIN_MS = 5000;
/** No answer to Collect by then: the box can be closed again (the server pays once, however often it is asked). */
const ANSWER_MS = 10_000;
/** How long the new balance shows before the panel goes. */
const THANKS_MS = 1800;

/** Counts up to `n` from what it showed before (from 0 at first). For the eye only. */
function useCountUp(n: number) {
  const [shown, setShown] = useState(() => (reducedMotion() ? n : 0));
  const at = useRef(shown);
  useEffect(() => {
    const set = (v: number) => setShown((at.current = v));
    if (reducedMotion()) return set(n);
    const from = at.current;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const p = Math.min(1, Math.max(0, now - start) / COUNT_MS);
      set(Math.round(from + (n - from) * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [n]);
  return shown;
}

/** The newest game whose ad can still be watched: each finished game has one. */
export const adGame = (rewards: WaitingReward[]) => rewards.find((r) => r.ads && r.coins > 0 && r.odds.length > 0 && !r.ticket?.confirmed);
export const sum = (rewards: WaitingReward[]) => rewards.reduce((n, r) => n + r.coins + (r.day ?? 0), 0);

/**
 * What the finished games earned, on the home screen: collected as it is, or multiplied by the Wheel
 * of Luck for one ad. The server pays once, whichever comes first; until then the reward waits there,
 * so a failed ad or a lost connection costs nothing. Only collecting closes it (swiped away by
 * mistake, it came back after the next game and looked like a second payment), or Not now once
 * collecting failed.
 */
export default function RewardPanel({ waiting, onGone }: { waiting: Waiting; onGone: () => void }) {
  const [open, setOpen] = useState(true);
  const [{ rewards, balance }, setWaiting] = useState(waiting);
  const [phase, setPhase] = useState<Phase>('choose');
  /** What went wrong; `check`: the ad may still be confirmed. */
  const [problem, setProblem] = useState<{ text: string; check?: boolean } | null>(null);
  const [adsOff, setAdsOff] = useState(false);
  /** What was paid here (0: it had been collected before), with its `ticket` for a watched ad. */
  const [paid, setPaid] = useState<{ n: number; ticket?: AdTicket } | null>(null);
  // Counts the player's choices: an ad's answer that comes after another choice changes nothing here.
  const choice = useRef(0);

  const game = adsHere() && !adsOff ? adGame(rewards) : undefined;
  const ticket = paid?.ticket ?? game?.ticket ?? null;
  const total = paid ? paid.n : sum(rewards);
  const shown = useCountUp(total);
  const adRuns = phase === 'spinning' || phase === 'watching' || phase === 'confirming';

  const close = () => {
    choice.current++;
    setOpen(false);
    window.setTimeout(onGone, 250);
  };

  const fail = (text: string, check = false) => {
    setProblem({ text, check });
    setPhase('choose');
  };
  const offline = () => t('You’re offline. Your reward is safe: collect it when you’re back online.');
  const safe = (text: string) => `${text} ${t('Your reward is still here.')}`;
  const failed = (e: unknown) => fail(e instanceof CloudError && e.kind === 'offline' ? offline() : safe(t('That didn’t work.')));

  const collected = (n: number, now: number) => {
    setWaiting({ rewards, balance: now });
    setPaid({ n });
    setProblem(null);
    setPhase('collected');
  };

  const collect = async () => {
    choice.current++;
    setProblem(null);
    setPhase('collecting');
    try {
      const late = new Promise<never>((_, no) => window.setTimeout(() => no(new CloudError('offline')), ANSWER_MS));
      const r = await Promise.race([collectRewards(rewards.map((x) => x.session)), late]);
      // Paid: the amount has been on screen all along, so the box just goes.
      if (!r.paid) return collected(0, r.balance);
      sfx.tada();
      buzz([30, 30, 60]);
      close();
    } catch (e) {
      failed(e);
    }
  };

  const keepTicket = (session: string, tk: AdTicket) => setWaiting((w) => ({ ...w, rewards: w.rewards.map((r) => (r.session === session ? { ...r, ticket: tk } : r)) }));

  /** The server's word on the ad: paid, too late, or collected on another phone in the meantime. */
  const settle = async (r: WaitingReward, tk: AdTicket) => {
    keepTicket(r.session, tk);
    if (!tk.refused) {
      balanceIs(tk.balance);
      setWaiting((w) => ({ balance: tk.balance, rewards: w.rewards.filter((x) => x.session !== r.session) }));
      setPaid({ n: tk.base * tk.multiplier + (r.day ?? 0), ticket: tk });
      setPhase('won');
    } else if (tk.refused === 'collected') collected(0, tk.balance);
    else fail(safe(t('The ad was confirmed too late.')));
  };

  const confirm = async (r: WaitingReward, tk: AdTicket) => {
    const mine = ++choice.current;
    setProblem(null);
    setPhase('confirming');
    try {
      const answer = await confirmation(tk.ticket);
      if (mine !== choice.current) return;
      if (answer === 'timeout') fail(t('The ad isn’t confirmed yet. Check again in a moment, or collect your reward without the multiplier.'), true);
      else await settle(r, answer);
    } catch (e) {
      if (mine === choice.current) failed(e);
    }
  };

  const watch = async (r: WaitingReward, tk: AdTicket) => {
    const mine = ++choice.current;
    setProblem(null);
    setPhase('watching');
    try {
      const ended = await playAd(tk.ticket);
      if (mine !== choice.current) return;
      if (ended === 'earned') await confirm(r, tk);
      else fail(safe(ended === 'closed' ? t('The ad was closed before the end.') : t('No ad is available right now.')));
    } catch (e) {
      if (mine === choice.current) failed(e);
    }
  };

  const spin = async (r: WaitingReward) => {
    const mine = ++choice.current;
    setProblem(null);
    setPhase('opening');
    try {
      const tk = await openTicket(r.session);
      if (mine !== choice.current) return;
      if (tk.confirmed) return void (await settle(r, tk));
      keepTicket(r.session, tk);
      setPhase('spinning');
    } catch (e) {
      if (mine !== choice.current) return;
      if (!(e instanceof CloudError) || e.kind !== 'limit') return failed(e);
      // Ads are off now, or the reward went on another phone: the server's list says which.
      setAdsOff(true);
      const now = await fetchWaiting().catch(() => null);
      if (mine !== choice.current) return;
      if (now && !now.rewards.length) collected(0, now.balance);
      else {
        if (now) setWaiting(now);
        fail(safe(t('No ad is available right now.')));
      }
    }
  };

  // The wheel stopped on the server's result: the ad follows.
  const stopped = () => {
    if (phase === 'spinning' && game?.ticket) void watch(game, game.ticket);
  };
  useEffect(() => {
    if (phase !== 'spinning') return;
    const id = window.setTimeout(stopped, SPIN_MS);
    return () => window.clearTimeout(id);
  }, [phase]);

  // The new balance, then home; after an ad the player goes on (another game's reward may wait).
  useEffect(() => {
    if (phase !== 'collected') return;
    const id = window.setTimeout(close, THANKS_MS);
    return () => window.clearTimeout(id);
  }, [phase]);
  const goOn = () => {
    if (phase !== 'won' || !rewards.length) return close();
    setPaid(null);
    setPhase('choose');
  };

  const done = phase === 'won' || phase === 'collected';
  const bonus = rewards.find((r) => r.day !== null)?.day ?? 0;

  return (
    <Sheet
      open={open}
      onClose={close}
      title={done ? t('Collected') : t('Your reward')}
      closeLabel={problem ? t('Not now') : null}
      locked={!problem && !done}
      action={
        <>
          <BigButton variant={adRuns ? 'light' : 'primary'} busy={phase === 'collecting'} onClick={done ? goOn : () => void collect()}>
            {done ? t('Done') : adRuns ? t('Collect without the multiplier') : t('Collect')}
          </BigButton>
          {game && !done && !adRuns && (
            <BigButton className="reward-ad" busy={phase === 'opening'} disabled={phase === 'collecting'} onClick={() => void (ticket ? watch(game, ticket) : spin(game))}>
              {ticket ? (
                t('Watch the ad for x{m}', { m: ticket.multiplier })
              ) : (
                <>
                  <span>{t('Watch ad')}</span> <span className="reward-ad-why">{t('Multiply reward')}</span>
                </>
              )}
            </BigButton>
          )}
        </>
      }
    >
      <div className="reward-panel">
        {total > 0 && (
          <p className="reward-amount">
            <Dice n={total} sign size="large" shown={shown} />
          </p>
        )}
        {!done && !adRuns && (rewards.length > 1 || bonus > 0) && (
          <p className="fine-print">
            {rewards.length > 1 && `${t('From {n} finished games.', { n: rewards.length })} `}
            {bonus > 0 && fill(t('With {amount} for the first game of the day.'), { amount: <Dice n={bonus} sign size="compact" /> })}
          </p>
        )}
        {(adRuns || phase === 'won') && ticket && <Wheel odds={(game ?? waiting.rewards[0]).odds} result={ticket.multiplier} onStop={stopped} />}
        <div className="reward-say" role="status">
          {problem && <p className="notice bad">{problem.text}</p>}
          {(phase === 'watching' || phase === 'confirming') && ticket && (
            <p className="lead">
              {fill(phase === 'watching' ? t('x{m}! Watch the ad to the end for {total}.', { m: ticket.multiplier }) : t('x{m}! Checking the ad for {total}.', { m: ticket.multiplier }), {
                total: <Dice n={ticket.base * ticket.multiplier} />,
              })}
            </p>
          )}
          {done && (
            <p className="lead">
              {paid?.n === 0 && `${t('This reward was collected already.')} `}
              {paid?.ticket && <strong>{t('x{m}!', { m: paid.ticket.multiplier })} </strong>}
              {fill(t('Your balance: {amount}'), { amount: <Dice n={balance} /> })}
            </p>
          )}
        </div>
        {game && phase === 'choose' && !problem && (
          <p className="fine-print reward-how">
            {ticket
              ? fill(t('The Wheel of Luck stopped at x{m}: watch the ad to the end for {total} instead of {base}.', { m: ticket.multiplier }), { base: <Dice n={ticket.base} />, total: <Dice n={ticket.base * ticket.multiplier} /> })
              : fill(t('For one ad, the Wheel of Luck multiplies {base} from your last game: {odds}.', { odds: oddsText(game.odds) }), { base: <Dice n={game.coins} /> })}
          </p>
        )}
        {problem?.check && game?.ticket && (
          <BigButton variant="glass" size="md" onClick={() => void confirm(game, game.ticket!)}>
            {t('Check again')}
          </BigButton>
        )}
      </div>
    </Sheet>
  );
}
