import { useEffect, useState } from 'react';
import BigButton from '../components/BigButton';
import { SkeletonList } from '../components/Skeleton';
import { t } from '../i18n';
import { refreshAccount, useAccount } from '../net/account';
import { cloudOn, CloudError } from '../net/cloud';
import { profileStats, type VerifiedStats } from '../net/social';

/** Verified numbers as stat tiles: games, wins, losses, achievements. */
export function VerifiedTiles({ stats }: { stats: VerifiedStats }) {
  const tiles: [number, string][] = [
    [stats.games, t('Games played')],
    [stats.wins, t('Wins')],
    [stats.losses, t('Losses')],
    [stats.achievements, t('Achievements')],
  ];
  return (
    <div className="profile-stats">
      {tiles.map(([n, label]) => (
        <div key={label} className="stat-tile">
          <span className="stat-num">{n}</span>
          <span className="stat-label">{label}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Profile: what the server verified for this user (supabase/migrations/20261219000000_social_accounts.sql),
 * next to the phone's own counts above it. Only once this phone has a user on the server; never signs in.
 */
export default function MyVerifiedStats() {
  const account = useAccount();
  const [stats, setStats] = useState<VerifiedStats | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  // Who this phone is, read once here too (Settings does it as well; it never makes a user).
  useEffect(() => {
    if (cloudOn) void refreshAccount().catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!cloudOn || !account.signedIn) return;
    let live = true;
    setError(null);
    setStats(undefined);
    profileStats().then(
      (s) => live && setStats(s),
      (e) => live && setError(e instanceof CloudError && e.kind === 'offline' ? t('You’re offline. Verified stats need a connection.') : t('That didn’t work. Try again in a moment.')),
    );
    return () => {
      live = false;
    };
  }, [account.signedIn, tries]);

  if (!cloudOn || !account.signedIn) return null;
  return (
    <>
      <h2 className="section-title">{t('Verified stats')}</h2>
      {account.username && <p className="setting-hint">@{account.username}</p>}
      {error ? (
        <>
          <p className="notice bad">{error}</p>
          <BigButton variant="light" onClick={() => setTries((n) => n + 1)}>
            {t('Try again')}
          </BigButton>
        </>
      ) : stats === undefined ? (
        <SkeletonList rows={2} />
      ) : stats ? (
        <VerifiedTiles stats={stats} />
      ) : null}
      <p className="fine-print">{t('Counted by the server from games it saw finish, so friends can trust them. Wins and losses come from games in a room.')}</p>
    </>
  );
}
