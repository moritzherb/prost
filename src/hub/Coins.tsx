import { useCallback, useEffect, useState } from 'react';
import BigButton from '../components/BigButton';
import Sheet from '../components/Sheet';
import { Skeleton, SkeletonGroup } from '../components/Skeleton';
import { adsHere, fetchOffer, watchAd, wheelAngle, type AdOffer, type AdPurpose, type WheelOdd } from '../economy/ads';
import { COIN_PAGE, fetchCoins, type CoinEntry, type Coins } from '../economy/coins';
import { buyPack, fetchPacks, type Pack } from '../economy/packs';
import { getLang, t } from '../i18n';
import { reducedMotion } from '../lib/cardFly';
import { CloudError, cloudOn } from '../net/cloud';
import { HubPage, HubRow, HubSection } from './HubPage';

/** A game's name for its id (Hub passes the registry's: imported here, it would pull game code into the start-up script). */
export type NameOf = (game: string) => string | undefined;

/** What a change in the wallet was for. */
export function coinLabel(e: CoinEntry, nameOf: NameOf) {
  if (e.kind === 'game') {
    const name = e.game ? nameOf(e.game) : undefined;
    return name ? t(name) : t('A finished game');
  }
  if (e.kind === 'day') return t('First game of the day');
  if (e.kind === 'ad') return t('Rewarded ad');
  if (e.kind === 'wheel') return t('Wheel of Luck bonus');
  if (e.kind === 'refund') return t('Refund');
  if (e.kind === 'iap') return t('Dice Coins bought');
  return e.amount > 0 ? t('Coins received') : t('Coins spent');
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** The wallet's head: the balance, as the server has it. */
export function Balance({ coins }: { coins: Coins }) {
  return (
    <section className="hub-card coins-head">
      <p className="coins-balance">
        <span className="stat-num">{coins.balance.toLocaleString(getLang())}</span> {t('Dice Coins')}
      </p>
      <p className="fine-print">{t('Coins are kept on the server with your account, on every phone you sign in on.')}</p>
    </section>
  );
}

/** What a finished game pays, from the server's rules; amounts still open are left out. */
export function Earn({ coins }: { coins: Coins }) {
  const r = coins.rules;
  const rows = [
    [t('Short game'), r.short],
    [t('Medium game'), r.medium],
    [t('Long game'), r.long],
    [t('Open-ended game'), r.session],
    [t('First game of the day'), r.firstOfDay],
  ].filter((x): x is [string, number] => typeof x[1] === 'number' && x[1] > 0);
  if (!rows.length) return null;
  return (
    <HubSection title={t('How to earn')} note={t('Games count when you finish them while connected. Premium adds no coins.')}>
      {rows.map(([label, n]) => (
        <HubRow key={label} icon="coins" label={label} trailing={<span className="coins-amount up">{signed(n)}</span>} />
      ))}
    </HubSection>
  );
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString(getLang(), { hour: '2-digit', minute: '2-digit' });
const pct = (odds: WheelOdd[]) => {
  const total = odds.reduce((n, o) => n + o.weight, 0);
  return odds.map((o) => `x${o.multiplier} ${Math.round((o.weight / total) * 100)} %`).join(', ');
};

/** Rewarded ads, as the server offers them now. Nothing shows while both kinds are off. */
export function AdOffers({ offer, busy, now, onWatch }: { offer: AdOffer; busy: AdPurpose | null; now: number; onWatch: (p: AdPurpose) => void }) {
  if (offer.coins === null && !offer.wheel && !offer.multiplier) return null;
  const waitUntil = offer.nextAt !== null && offer.nextAt > now ? offer.nextAt : null;
  const blocked = offer.left === 0 ? t('No more ads today.') : waitUntil ? t('Next ad from {time}.', { time: clock(waitUntil) }) : null;
  return (
    // Own section: the buttons sit under the list card, not inside it.
    <section className="section hub-section">
      <h2 className="section-title">{t('Earn more')}</h2>
      {offer.multiplier && (
        <div className="settings-list">
          <HubRow
            icon="zap"
            label={t('x{n} on your next game', { n: offer.multiplier.value })}
            hint={t('Until {time}. Only the game’s coins are multiplied.', { time: new Date(offer.multiplier.expiresAt).toLocaleString(getLang(), { dateStyle: 'short', timeStyle: 'short' }) })}
          />
        </div>
      )}
      <div className="stack">
        {offer.coins !== null && (
          <BigButton variant="light" busy={busy === 'coins'} disabled={!!blocked || busy !== null} onClick={() => onWatch('coins')}>
            {t('Watch an ad for {n} Dice Coins', { n: offer.coins })}
          </BigButton>
        )}
        {offer.wheel && !offer.multiplier && (
          <BigButton variant="light" busy={busy === 'wheel'} disabled={!!blocked || busy !== null} onClick={() => onWatch('wheel')}>
            {t('Watch an ad to spin the Wheel of Luck')}
          </BigButton>
        )}
      </div>
      {offer.wheel && !offer.multiplier && <p className="fine-print">{t('The wheel multiplies the coins of your next finished game: {odds}.', { odds: pct(offer.odds) })}</p>}
      <p className="fine-print">{blocked ?? t('Optional. Paid only when the ad has played to the end.')}</p>
    </section>
  );
}

/** Coin packages: the server's amount, the store's price. Nothing shows outside the store app. */
export function Packs({ packs, busy, onBuy }: { packs: Pack[]; busy: string | null; onBuy: (p: Pack) => void }) {
  if (!packs.length) return null;
  return (
    <HubSection title={t('Buy Dice Coins')} note={t('Payment goes through your App Store or Google Play account. Coins never turn into XP.')}>
      {packs.map((p) => (
        <HubRow
          key={p.product}
          icon="coins"
          label={t('{n} Dice Coins', { n: p.coins.toLocaleString(getLang()) })}
          hint={busy === p.product ? t('Waiting for the store…') : undefined}
          onClick={busy ? undefined : () => onBuy(p)}
          trailing={<span className="coins-price">{p.price}</span>}
        />
      ))}
    </HubSection>
  );
}

/** The wheel, turned to the server's result (it never picks one itself). */
export function Wheel({ odds, result }: { odds: WheelOdd[]; result: number | null }) {
  const total = odds.reduce((n, o) => n + o.weight, 0) || 1;
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (result === null) return;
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
      <svg viewBox="0 0 100 100" className="wheel-disc" style={{ transform: `rotate(${turn}deg)`, transition: reducedMotion() ? 'none' : undefined }}>
        {slices}
      </svg>
    </div>
  );
}

/** #/hub/coins: the Dice Coins wallet, how coins are earned, and every change. */
export default function CoinsPage({ nameOf }: { nameOf: NameOf }) {
  const [coins, setCoins] = useState<Coins | null>(null);
  const [error, setError] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [offer, setOffer] = useState<AdOffer | null>(null);
  const [adBusy, setAdBusy] = useState<AdPurpose | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [spin, setSpin] = useState<{ odds: WheelOdd[]; result: number; done: boolean } | null>(null);
  const [packs, setPacks] = useState<Pack[]>([]);
  const [buying, setBuying] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(false);
    try {
      const c = await fetchCoins();
      setCoins(c);
      setMore(c.history.length === COIN_PAGE);
    } catch {
      setError(true);
    }
    // Rewarded ads only where the store app can show them; the wallet works without.
    if (adsHere()) setOffer(await fetchOffer().catch(() => null));
    setPacks(await fetchPacks().catch(() => []));
  }, []);

  const buy = async (pack: Pack) => {
    const before = coins?.balance ?? 0;
    setBuying(pack.product);
    setNotice(null);
    const result = await buyPack(pack.product);
    if (result === 'cancelled') setNotice({ ok: false, text: t('Purchase cancelled. Nothing was charged.') });
    else if (result === 'pending') setNotice({ ok: false, text: t('The store still has to approve this purchase. The coins come once it does.') });
    else if (result !== 'ok') setNotice({ ok: false, text: t('The purchase didn’t go through. Check your connection and try again.') });
    else {
      // The server pays once RevenueCat has the purchase (its webhook, or the sync the app asks for).
      let arrived = false;
      for (let i = 0; i < 15 && !arrived; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const c = await fetchCoins().catch(() => null);
        if (c) setCoins(c);
        arrived = !!c && c.balance > before;
      }
      setNotice(
        arrived
          ? { ok: true, text: t('{n} Dice Coins added.', { n: pack.coins.toLocaleString(getLang()) }) }
          : { ok: true, text: t('Bought. The coins show up here as soon as the store confirms the purchase.') },
      );
    }
    setBuying(null);
  };

  const watch = async (purpose: AdPurpose) => {
    const odds = offer?.odds ?? [];
    setAdBusy(purpose);
    setNotice(null);
    try {
      const r = await watchAd(purpose);
      if (r === 'closed') setNotice({ ok: false, text: t('The ad was closed before the end. Nothing was added.') });
      else if (r === 'unavailable') setNotice({ ok: false, text: t('No ad is available right now. Try again later.') });
      else if (r.refused === 'timeout') setNotice({ ok: false, text: t('The ad network hasn’t confirmed the ad yet. If it does, it shows up here.') });
      else if (r.refused) setNotice({ ok: false, text: t('That ad couldn’t count this time (today’s limit, or it took too long). Nothing was added.') });
      else if (purpose === 'coins') setNotice({ ok: true, text: t('+{n} Dice Coins for the ad.', { n: r.coins ?? 0 }) });
      else if (r.multiplier !== null) setSpin({ odds, result: r.multiplier, done: false });
    } catch (e) {
      const kind = e instanceof CloudError ? e.kind : 'failed';
      setNotice({ ok: false, text: kind === 'limit' ? t('Not available right now. Try again later.') : kind === 'offline' ? t('You’re offline. Try again when connected.') : t('That didn’t work. Try again.') });
    }
    setAdBusy(null);
    void load();
  };
  useEffect(() => {
    if (cloudOn) void load();
  }, [load]);

  const older = async () => {
    if (!coins) return;
    setBusy(true);
    try {
      const page = await fetchCoins(coins.history.at(-1)?.id);
      setCoins({ ...page, history: [...coins.history, ...page.history.filter((e) => !coins.history.some((x) => x.id === e.id))] });
      setMore(page.history.length === COIN_PAGE);
    } catch {
      setError(true);
    }
    setBusy(false);
  };

  return (
    <HubPage title={t('Dice Coins')} lead={t('Coins for the games you finish. Spend them on looks in the shop.')}>
      {!cloudOn && <p className="lead">{t('Dice Coins need the prost server, which this copy of the app isn’t connected to.')}</p>}
      {cloudOn && error && (
        <>
          <p className="notice bad">{t('That didn’t work. Try again.')}</p>
          <BigButton variant="light" onClick={() => void load()}>
            {t('Try again')}
          </BigButton>
        </>
      )}
      {cloudOn && !coins && !error && (
        <SkeletonGroup>
          <Skeleton height="96px" />
          <Skeleton height="56px" />
          <Skeleton height="56px" />
        </SkeletonGroup>
      )}
      {coins && (
        <>
          <Balance coins={coins} />
          {notice && (
            <p className={`notice ${notice.ok ? 'good' : 'bad'}`} role="status">
              {notice.text}
            </p>
          )}
          {offer && <AdOffers offer={offer} busy={adBusy} now={Date.now()} onWatch={(p) => void watch(p)} />}
          <Packs packs={packs} busy={buying} onBuy={(p) => void buy(p)} />
          <Earn coins={coins} />
          <HubSection title={t('History')} note={coins.history.length ? undefined : t('Nothing yet. Finish a game to earn your first coins.')}>
            {coins.history.map((e) => (
              <HubRow
                key={e.id}
                icon={e.kind === 'game' ? 'dice' : 'coins'}
                label={coinLabel(e, nameOf)}
                hint={new Date(e.at).toLocaleString(getLang(), { dateStyle: 'medium', timeStyle: 'short' })}
                trailing={<span className={`coins-amount ${e.amount > 0 ? 'up' : 'down'}`}>{signed(e.amount)}</span>}
              />
            ))}
          </HubSection>
          {more && (
            <BigButton variant="light" busy={busy} onClick={() => void older()}>
              {t('Show older')}
            </BigButton>
          )}
        </>
      )}
      <Sheet open={!!spin} onClose={() => setSpin(null)} title={t('Wheel of Luck')} closeLabel={t('Got it')}>
        {spin && (
          <div className="wheel-result" onTransitionEnd={() => setSpin({ ...spin, done: true })}>
            <Wheel odds={spin.odds} result={spin.result} />
            <p className="lead" aria-live="polite">
              {spin.done || reducedMotion()
                ? spin.result > 1
                  ? t('x{n}! Your next finished game pays {n} times its coins.', { n: spin.result })
                  : t('x1 this time: no bonus.')
                : '\u00a0'}
            </p>
          </div>
        )}
      </Sheet>
    </HubPage>
  );
}
