import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import BigButton from '../components/BigButton';
import { getLang, t } from '../i18n';
import { CloudError, cloudOn } from '../net/cloud';
import { grants } from '../premium/entitlements';
import { COSMETICS } from '../premium/cosmetics';
import { LockBadge } from '../premium/PremiumLock';
import { openPaywall } from '../premium/paywallStore';
import { useEntitlements } from '../premium/store';
import { claim, claimable, fetchSeason, reached, weekOf, type Level, type Reward, type Season, type Track } from '../progress/season';
import { SkeletonCard, SkeletonGroup, Skeleton, SkeletonText } from '../components/Skeleton';
import { HubPage, HubSection } from './HubPage';

/** A reward's name: the Collection look it unlocks, else its id. */
const rewardName = (r: Reward) => {
  const c = COSMETICS.find((x) => x.requires === `item:${r.item}`);
  return c ? t(c.name) : r.item;
};

const HOW = () => (
  <section className="section">
    <h2 className="section-title">{t('How it works')}</h2>
    <p className="fine-print">
      {t('A season runs for 8 weeks. Play a lot and you can reach the last level sooner. Every game you finish earns XP; each level opens a reward. The free track is for everyone. The Premium track adds a second reward on its levels, and levels you reached before unlocking it count straight away. Rewards are looks for your Collection, never anything about drinking.')}
    </p>
  </section>
);

/** The pass's head card and its first levels, while the season is on its way. */
const PassSkeleton = () => (
  <SkeletonGroup>
    <SkeletonCard>
      <Skeleton width="55%" height="1.5em" />
      <SkeletonText lines={2} />
    </SkeletonCard>
    {[0, 1, 2].map((i) => (
      <Skeleton key={i} height="64px" />
    ))}
  </SkeletonGroup>
);

/** #/hub/pass: the running season's two tracks, or why there's none. */
export default function SeasonPass() {
  const owned = useEntitlements();
  const [season, setSeason] = useState<Season | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setSeason(await fetchSeason());
      setError('');
    } catch (e) {
      setError(e instanceof CloudError && e.kind === 'offline' ? t('You’re offline. The Season Pass needs a connection; playing doesn’t.') : t('The Season Pass can’t be reached right now. Try again later.'));
      // Not "no season": a failed first load stays unloaded, so the screen offers a retry instead.
    }
  }, []);
  useEffect(() => {
    if (cloudOn) void refresh();
  }, [refresh]);
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    await refresh();
    setRetrying(false);
  };

  if (!cloudOn) {
    return (
      <HubPage title={t('Season Pass')} lead={t('The Season Pass isn’t available in this version of the app.')}>
        <HOW />
      </HubPage>
    );
  }

  const premiumTrack = !!season && (season.premium || grants(owned, `season_pass:${season.id}`));
  const open = season ? claimable(season, premiumTrack) : [];
  /** Claim each reward on its own (free ones first): one refused claim doesn't stop the others. */
  const take = async (list: { level: number; track: Track }[]) => {
    if (!season || busy) return;
    setBusy(true);
    let failed: unknown = null;
    for (const c of [...list].sort((a, b) => Number(a.track === 'premium') - Number(b.track === 'premium'))) {
      try {
        await claim(c.level, c.track, season.id);
      } catch (e) {
        failed ??= e;
      }
    }
    await refresh();
    if (failed) setError(failed instanceof CloudError && failed.kind === 'premium' ? t('Your Premium isn’t confirmed by the server yet. Try Restore purchases.') : t('That didn’t work. Try again.'));
    setBusy(false);
  };

  return (
    <HubPage title={t('Season Pass')}>
      {error && <p className="notice bad">{error}</p>}
      {season === undefined &&
        (error ? (
          <BigButton variant="light" disabled={retrying} onClick={() => void retry()}>
            {t('Try again')}
          </BigButton>
        ) : (
          <PassSkeleton />
        ))}
      {season === null && (
        <>
          <p className="lead">{t('No season is running right now. When one starts, it shows up here, and your finished games count from then on.')}</p>
          <HOW />
        </>
      )}
      {season && (
        <>
          <section className="hub-card pass-head">
            <h2 className="pass-name">{season.name}</h2>
            <p className="setting-hint">
              {t('Week {n} of {all}', { n: weekOf(season, Date.now()).week, all: weekOf(season, Date.now()).weeks })}
              {' · '}
              {t('Ends {date}', { date: new Date(season.endsAt).toLocaleDateString(getLang(), { dateStyle: 'medium' }) })}
            </p>
            <p className="pass-xp">
              <span className="stat-num">{season.xp}</span> {t('XP')} · {t('Level {n} of {all}', { n: reached(season), all: season.levels.length })}
            </p>
            <p className="fine-print">{t('XP comes from games you finish while connected, and from achievements.')}</p>
            {open.length > 0 && (
              <BigButton disabled={busy} onClick={() => void take(open)}>
                {t('Claim {n} rewards', { n: open.length })}
              </BigButton>
            )}
          </section>
          <HubSection title={t('Levels')}>
            <ol className="pass-levels">
              {season.levels.map((l, i) => (
                <LevelRow key={i} level={l} index={i} season={season} premiumTrack={premiumTrack} busy={busy} onClaim={(track) => void take([{ level: i, track }])} />
              ))}
            </ol>
          </HubSection>
          <HOW />
        </>
      )}
    </HubPage>
  );
}

export function LevelRow({ level, index, season, premiumTrack, busy, onClaim }: { level: Level; index: number; season: Season; premiumTrack: boolean; busy: boolean; onClaim: (track: Track) => void }) {
  const done = season.xp >= level.xp;
  const prev = index ? season.levels[index - 1].xp : 0;
  const fill = done ? 1 : Math.max(0, (season.xp - prev) / Math.max(1, level.xp - prev));
  const cell = (track: Track) => {
    const r = level[track];
    if (!r) return <span className="pass-cell empty">–</span>;
    const claimed = season.claims.has(`${index}:${track}`);
    const locked = track === 'premium' && !premiumTrack;
    if (locked)
      return (
        <button type="button" className="pass-cell premium-locked" onClick={() => openPaywall('season.premium-track')} aria-label={`${rewardName(r)}. ${t('Premium feature, locked. Tap to learn more.')}`}>
          <span className="hub-muted">{rewardName(r)}</span>
          <LockBadge />
        </button>
      );
    if (claimed) return <span className="pass-cell claimed">{rewardName(r)} ✓</span>;
    return done ? (
      <button type="button" className="pass-cell ready" disabled={busy} onClick={() => onClaim(track)}>
        {t('Claim {name}', { name: rewardName(r) })}
      </button>
    ) : (
      <span className="pass-cell">{rewardName(r)}</span>
    );
  };
  return (
    <li className={`pass-level${done ? ' done' : ''}`}>
      <span className="pass-level-n">{t('Level {n}', { n: index + 1 })}</span>
      <span className="pass-level-xp">{t('{n} XP', { n: level.xp })}</span>
      <span className="pass-bar" aria-hidden="true">
        <span style={{ '--p': `${fill * 100}%` } as CSSProperties} />
      </span>
      <span className="pass-track">
        <span className="pass-track-name">{t('Free')}</span>
        {cell('free')}
      </span>
      <span className="pass-track">
        <span className="pass-track-name">{t('Premium')}</span>
        {cell('premium')}
      </span>
    </li>
  );
}
