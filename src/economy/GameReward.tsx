import { useEffect, useState } from 'react';
import BigButton from '../components/BigButton';
import Sheet from '../components/Sheet';
import { t } from '../i18n';
import { reducedMotion } from '../lib/cardFly';
import { CloudError } from '../net/cloud';
import { adsHere, confirmation, fetchGameReward, oddsText, openTicket, playAd, wheelAngle, type AdTicket, type GameReward as Reward, type WheelOdd } from './ads';

/** The wheel, turned to the server's result (it never picks one itself). */
export function Wheel({ odds, result, onStop }: { odds: WheelOdd[]; result: number | null; onStop?: () => void }) {
  const total = odds.reduce((n, o) => n + o.weight, 0) || 1;
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (result === null) return;
    if (reducedMotion()) {
      setTurn(wheelAngle(odds, result));
      onStop?.();
      return;
    }
    const id = requestAnimationFrame(() => setTurn(wheelAngle(odds, result)));
    return () => cancelAnimationFrame(id);
  }, [odds, result]);
  let start = 0;
  const slices = odds.map((o, i) => {
    const size = (o.weight / total) * 360;
    const a0 = ((start - 90) * Math.PI) / 180;
    const a1 = ((start + size - 90) * Math.PI) / 180;
    const mid = ((start + size / 2 - 90) * Math.PI) / 180;
    start += size;
    return (
      <g key={o.multiplier}>
        <path d={`M50 50 L${50 + 48 * Math.cos(a0)} ${50 + 48 * Math.sin(a0)} A48 48 0 ${size > 180 ? 1 : 0} 1 ${50 + 48 * Math.cos(a1)} ${50 + 48 * Math.sin(a1)} Z`} className={`wheel-slice s${i % 4}`} />
        <text x={50 + 32 * Math.cos(mid)} y={50 + 32 * Math.sin(mid)} className="wheel-label">
          x{o.multiplier}
        </text>
      </g>
    );
  });
  return (
    <div className="wheel" aria-hidden="true">
      <span className="wheel-pointer" />
      <svg
        viewBox="0 0 100 100"
        className="wheel-disc"
        style={{ transform: `rotate(${turn}deg)`, transition: reducedMotion() ? 'none' : undefined }}
        onTransitionEnd={(e) => e.target === e.currentTarget && onStop?.()}
      >
        {slices}
      </svg>
    </div>
  );
}

type Phase = 'idle' | 'opening' | 'spinning' | 'watching' | 'waiting' | 'done' | 'one' | 'closed' | 'unavailable' | 'timeout' | 'late' | 'off' | 'error';

/**
 * On a game's end screen, once the server took the finish: what the game paid and, in the store
 * app, the optional ad. Choosing it opens the game's ticket (the server rolls the wheel), turns the
 * wheel to that result and then plays the ad. Extra coins show only after the server confirms.
 */
export default function GameReward({ session }: { session: string }) {
  const [reward, setReward] = useState<Reward | null>(null);
  const [ticket, setTicket] = useState<AdTicket | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    let live = true;
    fetchGameReward(session).then((r) => live && setReward(r), () => {});
    return () => {
      live = false;
    };
  }, [session]);

  if (!reward) return null;
  const offer = reward.ads && adsHere() && reward.odds.length > 0;
  const total = ticket ? ticket.base * ticket.multiplier : reward.coins;

  const watch = async (tk: AdTicket) => {
    setPhase('watching');
    try {
      const ended = await playAd(tk.ticket);
      if (ended !== 'earned') return setPhase(ended);
      setPhase('waiting');
      const r = await confirmation(tk.ticket);
      if (r === 'timeout') return setPhase('timeout');
      setTicket(r);
      setPhase(r.refused ? 'late' : 'done');
    } catch {
      setPhase('error');
    }
  };

  const start = async () => {
    setPhase('opening');
    try {
      const tk = await openTicket(session);
      setTicket(tk);
      if (tk.confirmed) return setPhase(tk.refused ? 'late' : 'done');
      setSheet(true);
      setPhase('spinning');
    } catch (e) {
      setPhase(e instanceof CloudError && e.kind === 'limit' ? 'off' : 'error');
    }
  };

  // The wheel stopped on the server's result: the ad follows, unless x1 has nothing to add.
  const stopped = () => {
    if (!ticket || phase !== 'spinning') return;
    if (ticket.multiplier === 1) setPhase('one');
    else void watch(ticket);
  };

  const kept = t('You keep your {n} Dice Coins for this game.', { n: reward.coins });
  const note: Partial<Record<Phase, string>> = {
    closed: `${t('The ad was closed before the end, so nothing was added.')} ${kept}`,
    unavailable: `${t('No ad is available right now.')} ${kept}`,
    timeout: t('The ad network hasn’t confirmed the ad yet. If it does, the extra coins show up in your Dice Coins.'),
    late: `${t('The confirmation came too late, so nothing was added.')} ${kept}`,
    off: kept,
    error: `${t('That didn’t work.')} ${kept}`,
  };
  const retry = ticket && (phase === 'closed' || phase === 'unavailable' || phase === 'error');

  return (
    <div className="game-reward">
      <p className="game-reward-coins">
        <span className="coins-amount up">+{phase === 'done' ? total : reward.coins}</span> {t('Dice Coins')}
        {reward.day !== null && <span className="fine-print"> · {t('+{n} for the first game of the day', { n: reward.day })}</span>}
      </p>
      {offer && phase === 'idle' && (
        <>
          <BigButton variant="light" onClick={() => void start()}>
            {t('Watch an ad for more Dice Coins')}
          </BigButton>
          <p className="fine-print">
            {t('Optional. You keep these {n} Dice Coins either way. Before the ad, the Wheel of Luck picks how many times this game’s coins you get: {odds}.', {
              n: reward.coins,
              odds: oddsText(reward.odds),
            })}
          </p>
        </>
      )}
      {offer && phase === 'opening' && <BigButton variant="light" busy onClick={() => {}}>{t('Watch an ad for more Dice Coins')}</BigButton>}
      {phase === 'done' && ticket && (
        <p className="notice good" role="status">
          {t('+{bonus} from the Wheel of Luck (x{m}). This game: {total} Dice Coins.', { bonus: ticket.bonus, m: ticket.multiplier, total })}
        </p>
      )}
      {phase === 'one' && <p className="fine-print">{t('x1 this time: no extra coins, so no ad.')}</p>}
      {note[phase] && (
        <p className="notice bad" role="status">
          {note[phase]}
        </p>
      )}
      {retry && (
        <BigButton variant="light" onClick={() => void watch(ticket)}>
          {t('Watch the ad for x{m}', { m: ticket.multiplier })}
        </BigButton>
      )}
      <Sheet open={sheet} onClose={() => setSheet(false)} title={t('Wheel of Luck')} closeLabel={t('Got it')}>
        {ticket && (
          <div className="wheel-result">
            <Wheel odds={reward.odds} result={ticket.multiplier} onStop={stopped} />
            <p className="lead" aria-live="polite">
              {phase === 'spinning' || phase === 'opening'
                ? ' '
                : phase === 'one'
                  ? t('x1 this time. The ad would add nothing, so none is shown. {kept}', { kept })
                  : phase === 'done'
                    ? t('x{m}! +{bonus} Dice Coins added. This game: {total}.', { m: ticket.multiplier, bonus: ticket.bonus, total })
                    : phase === 'watching' || phase === 'waiting'
                      ? t('x{m}! Watch the ad to the end to get {total} Dice Coins for this game.', { m: ticket.multiplier, total: ticket.base * ticket.multiplier })
                      : (note[phase] ?? ' ')}
            </p>
          </div>
        )}
      </Sheet>
    </div>
  );
}
