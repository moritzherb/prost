import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Dice, { Die, fill } from '../components/Dice';
import { getLang, t } from '../i18n';
import { CloudError } from '../net/cloud';
import { HubRow, HubSection } from '../hub/HubPage';
import { adsHere, coinConfirmation, fetchCoinOffer, openCoinTicket, playAd, type CoinOffer } from './ads';

type Phase = 'idle' | 'busy' | 'done' | 'closed' | 'unavailable' | 'timeout' | 'limit' | 'late' | 'account' | 'error';

/** When today's standalone ads come back, in the phone's time (the reset is 00:00 UTC). */
export const resetTime = (iso: string, lang = getLang()) =>
  new Date(iso).toLocaleString(lang, { weekday: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * The shop's standalone "watch an ad for coins" offer, in the store app only. Separate from the
 * post-game Wheel of Luck: its own tickets and a daily number of paid ads, both the server's.
 * Only AdMob's verified callback to the server pays; this shows what the server says. Only verified
 * accounts may watch: guests and unconfirmed email accounts see how to get there instead.
 */
export default function CoinsAd({ onBalance }: { onBalance: (n: number) => void }) {
  const [offer, setOffer] = useState<CoinOffer | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [paid, setPaid] = useState(0);

  const load = useCallback(() => fetchCoinOffer().then(setOffer, () => setOffer(null)), []);
  useEffect(() => {
    if (adsHere()) void load();
  }, [load]);

  if (!adsHere() || !offer?.enabled || offer.coins === null) return null;

  const watch = async () => {
    setPhase('busy');
    try {
      const tk = await openCoinTicket();
      const ended = await playAd(tk.ticket);
      if (ended !== 'earned') return setPhase(ended);
      const r = await coinConfirmation(tk.ticket);
      if (r === 'timeout') return setPhase('timeout');
      onBalance(r.balance);
      if (r.refused) return setPhase(r.refused === 'limit' ? 'limit' : r.refused === 'unverified' ? 'account' : 'late');
      setPaid(r.coins);
      setPhase('done');
    } catch (e) {
      setPhase(e instanceof CloudError && (e.kind === 'limit' || e.kind === 'account') ? e.kind : 'error');
    } finally {
      void load();
    }
  };

  const none = t('Failed, closed and unconfirmed ads don’t count.');
  const note: Partial<Record<Phase, { ok: boolean; text: ReactNode }>> = {
    done: { ok: true, text: fill(t('{amount} added.'), { amount: <Dice n={paid} sign /> }) },
    closed: { ok: false, text: `${t('The ad was closed before the end, so nothing was added.')} ${none}` },
    unavailable: { ok: false, text: `${t('No ad is available right now.')} ${none}` },
    timeout: { ok: false, text: t('The ad network hasn’t confirmed the ad yet. If it does, the reward goes to your wallet.') },
    limit: { ok: false, text: t('Today’s ads were already used up, so nothing was added.') },
    late: { ok: false, text: t('The confirmation came too late, so nothing was added.') },
    account: { ok: false, text: t('These ads are only for verified accounts, so nothing was added.') },
    error: { ok: false, text: t('That didn’t work.') },
  };
  const n = note[phase];

  return (
    <>
      <HubSection title={fill(t('Watch an ad for {dice}'), { dice: <Die /> })} note={t('Optional. Separate from the Wheel of Luck after games, which has no limit.')}>
        {!offer.verified ? (
          <HubRow icon={<Die />} label={t('Only for verified accounts')} hint={t('Sign in with Apple or Google, or confirm your email address.')} />
        ) : offer.left > 0 ? (
          <HubRow
            icon={<Die />}
            label={fill(t('Watch an ad for {dice}'), { dice: <Dice n={offer.coins} /> })}
            hint={t('{left} of {limit} ads left today.', { left: offer.left, limit: offer.limit })}
            onClick={phase === 'busy' ? undefined : () => void watch()}
            trailing={phase === 'busy' ? <span className="coins-amount">…</span> : undefined}
          />
        ) : (
          <HubRow icon={<Die />} label={t('No ads left today.')} hint={t('New ones from {time} (00:00 UTC).', { time: resetTime(offer.resetsAt) })} />
        )}
      </HubSection>
      {n && (
        <p className={`notice ${n.ok ? 'good' : 'bad'}`} role="status">
          {n.text}
        </p>
      )}
    </>
  );
}
