import { useCallback, useEffect, useState } from 'react';
import BigButton from '../components/BigButton';
import { Skeleton, SkeletonGroup } from '../components/Skeleton';
import { COIN_PAGE, fetchCoins, type CoinEntry, type Coins } from '../economy/coins';
import { getLang, t } from '../i18n';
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

/** #/hub/coins: the Dice Coins wallet, how coins are earned, and every change. */
export default function CoinsPage({ nameOf }: { nameOf: NameOf }) {
  const [coins, setCoins] = useState<Coins | null>(null);
  const [error, setError] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      const c = await fetchCoins();
      setCoins(c);
      setMore(c.history.length === COIN_PAGE);
    } catch {
      setError(true);
    }
  }, []);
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
