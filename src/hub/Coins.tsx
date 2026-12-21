import { useCallback, useEffect, useState } from 'react';
import BigButton from '../components/BigButton';
import { Skeleton, SkeletonGroup } from '../components/Skeleton';
import { claimChallenge, fetchChallenges, type Challenge } from '../economy/challenges';
import { COIN_PAGE, fetchCoins, type CoinEntry, type Coins } from '../economy/coins';
import { buyPack, fetchPacks, type Pack } from '../economy/packs';
import { captchaProblem } from '../components/CloudBits';
import { getLang, t, tx } from '../i18n';
import { cloudOn } from '../net/cloud';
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
  if (e.kind === 'wheel') return t('Wheel of Luck bonus');
  if (e.kind === 'refund') return t('Refund');
  if (e.kind === 'iap') return t('Dice Coins bought');
  if (e.kind === 'revoke') return t('Refunded purchase');
  if (e.kind === 'achievement') return t('Achievement');
  if (e.kind === 'challenge') return t('Challenge');
  if (e.kind === 'ad') return t('Ad watched');
  if (e.kind === 'reconcile') return t('Duplicate challenge reward taken back');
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
    <HubSection
      title={t('How to earn')}
      note={t('Games count when you finish them while connected. After a game in the app you can choose to watch an ad: the Wheel of Luck then multiplies that game’s coins. Premium adds no coins.')}
    >
      {rows.map(([label, n]) => (
        <HubRow key={label} icon="coins" label={label} trailing={<span className="coins-amount up">{signed(n)}</span>} />
      ))}
    </HubSection>
  );
}

const GOAL: Record<Challenge['metric'], string> = {
  games: tx('Finish {n} games'),
  tried: tx('Finish {n} different games'),
  long: tx('Finish {n} long games at their full length'),
  room: tx('Finish {n} room games'),
  wins: tx('Win {n} room games'),
};
/** The goals the server sets at 1 (daily-long-1, daily-room-1). */
const GOAL_ONE: Partial<typeof GOAL> = {
  long: tx('Finish 1 long game at its full length'),
  room: tx('Finish 1 room game'),
};

/** Today's and this week's challenges; nothing shows while there are none. */
export function Challenges({ list, busy, onClaim }: { list: Challenge[]; busy: string | null; onClaim: (c: Challenge) => void }) {
  if (!list.length) return null;
  return (
    <HubSection title={t('Challenges')} note={t('Counted from games finished while connected. Each pays once. Daily ones change at 00:00 UTC, weekly ones on Monday at 00:00 UTC.')}>
      {list.map((c) => {
        const done = c.progress >= c.target;
        return (
          <HubRow
            key={c.id}
            icon={c.claimed ? 'check' : 'target'}
            label={t((c.target === 1 && GOAL_ONE[c.metric]) || GOAL[c.metric], { n: c.target })}
            hint={`${c.period === 'daily' ? t('Today') : t('This week')} · ${c.claimed ? t('Claimed') : t('{n} of {all}', { n: c.progress, all: c.target })}`}
            onClick={done && !c.claimed && !busy ? () => onClaim(c) : undefined}
            trailing={<span className={`coins-amount${c.claimed ? '' : ' up'}`}>{busy === c.id ? '…' : done && !c.claimed ? t('Claim +{n}', { n: c.coins }) : `+${c.coins}`}</span>}
          />
        );
      })}
    </HubSection>
  );
}

/** Coin packages: the server's amount, the store's price. Nothing shows outside the store app. */
export function Packs({ packs, busy, onBuy }: { packs: Pack[]; busy: string | null; onBuy: (p: Pack) => void }) {
  if (!packs.length) return null;
  return (
    <HubSection
      title={t('Buy Dice Coins')}
      note={t('Payment goes through your App Store or Google Play account. Coins never turn into XP. You can ask Apple or Google for a refund under their refund policies; if they grant it, the coins from that purchase that are still unspent are taken back.')}
    >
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

/** #/hub/coins: the Dice Coins wallet, how coins are earned, and every change. */
export default function CoinsPage({ nameOf }: { nameOf: NameOf }) {
  const [coins, setCoins] = useState<Coins | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [packs, setPacks] = useState<Pack[]>([]);
  const [buying, setBuying] = useState<string | null>(null);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [claiming, setClaiming] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const c = await fetchCoins();
      setCoins(c);
      setMore(c.history.length === COIN_PAGE);
    } catch (e) {
      setError(captchaProblem(e) ?? t('That didn’t work. Try again.'));
    }
    setPacks(await fetchPacks().catch(() => []));
    setChallenges(await fetchChallenges().catch(() => []));
  }, []);

  const claim = async (c: Challenge) => {
    setClaiming(c.id);
    setNotice(null);
    try {
      await claimChallenge(c.id);
      setCoins(await fetchCoins());
      setChallenges(await fetchChallenges());
      setNotice({ ok: true, text: t('{n} Dice Coins added.', { n: c.coins.toLocaleString(getLang()) }) });
    } catch {
      setNotice({ ok: false, text: t('That didn’t work. Try again.') });
    }
    setClaiming(null);
  };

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
    } catch (e) {
      setError(captchaProblem(e) ?? t('That didn’t work. Try again.'));
    }
    setBusy(false);
  };

  return (
    <HubPage title={t('Dice Coins')} lead={t('Coins for the games you finish. Spend them on looks in the shop.')}>
      {!cloudOn && <p className="lead">{t('Dice Coins need the prost server, which this copy of the app isn’t connected to.')}</p>}
      {cloudOn && error && (
        <>
          <p className="notice bad">{error}</p>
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
          <Challenges list={challenges} busy={claiming} onClaim={(c) => void claim(c)} />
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
    </HubPage>
  );
}
