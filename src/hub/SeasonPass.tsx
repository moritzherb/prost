import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import BigButton from '../components/BigButton';
import { getLang, t } from '../i18n';
import { load, save } from '../lib/storage';
import { captchaProblem } from '../components/CloudBits';
import { CloudError, cloudOn } from '../net/cloud';
import { grants } from '../premium/entitlements';
import { COSMETICS } from '../premium/cosmetics';
import Glyph from '../components/Glyph';
import { openPaywall } from '../premium/paywallStore';
import { useEntitlements } from '../premium/store';
import { claim, claimable, fetchSeason, lastSeason, liquid, reached, weekOf, type Level, type Reward, type Season, type Track } from '../progress/season';
import { SkeletonCard, SkeletonGroup, Skeleton, SkeletonText } from '../components/Skeleton';
import { HubPage } from './HubPage';

const RARITY = { common: 'Common reward', rare: 'Rare reward', legendary: 'Legendary reward' } as const;

/** A reward's name: the Collection look it unlocks, else what kind of reward it is (placeholders), else its id. */
export const rewardName = (r: Reward) => {
  const c = COSMETICS.find((x) => x.requires === `item:${r.item}`);
  return c ? t(c.name) : r.rarity ? t(RARITY[r.rarity]) : r.item;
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
export const PassSkeleton = () => (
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

// Where the liquid stood when the pass was last shown, per season: it rises from there, not from empty.
let shown: { season: string; level: number } | null = null;
// The levels reached when the pass was last seen (kept), so newly reached ones light up once.
const SEEN = 'pass-seen';

/**
 * The running season: its head, then both tracks along two pipes (green for Free on the left, gold
 * for Premium on the right) that fill with the player's XP from level 1 at the bottom. Used by
 * #/hub/pass and by the page left of the first home page.
 */
export function PassBody() {
  const owned = useEntitlements();
  const [season, setSeason] = useState<Season | null | undefined>(lastSeason.get);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());

  const refresh = useCallback(async () => {
    try {
      const s = await fetchSeason();
      setSeason(s);
      setError('');
      return s;
    } catch (e) {
      setError(e instanceof CloudError && e.kind === 'offline' ? t('You’re offline. The Season Pass needs a connection; playing doesn’t.') : (captchaProblem(e) ?? t('The Season Pass can’t be reached right now. Try again later.')));
      // Not "no season": a failed first load stays unloaded, so the screen offers a retry instead.
      return undefined;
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
      <>
        <p className="lead">{t('The Season Pass isn’t available in this version of the app.')}</p>
        <HOW />
      </>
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
    const after = await refresh();
    if (after) {
      setFresh(new Set([...after.claims].filter((k) => !season.claims.has(k))));
      window.setTimeout(() => setFresh(new Set()), 900);
    }
    if (failed) setError(failed instanceof CloudError && failed.kind === 'premium' ? t('Your Premium isn’t confirmed by the server yet. Try Restore purchases.') : t('That didn’t work. Try again.'));
    setBusy(false);
  };

  return (
    <>
      {error && <p className="notice bad">{error}</p>}
      {season === undefined &&
        (error ? (
          <BigButton variant="light" busy={retrying} onClick={() => void retry()}>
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
          <PassHead season={season} open={open.length} busy={busy} onClaimAll={() => void take(open)} />
          <PassTrack season={season} premiumTrack={premiumTrack} busy={busy} fresh={fresh} onClaim={(level, track) => void take([{ level, track }])} />
          <HOW />
        </>
      )}
    </>
  );
}

function PassHead({ season, open, busy, onClaimAll }: { season: Season; open: number; busy: boolean; onClaimAll: () => void }) {
  const level = reached(season);
  const next = season.levels[level];
  const { week, weeks } = weekOf(season, Date.now());
  const total = season.levels.at(-1)!.xp;
  return (
    <section className="hub-card pass-head">
      <h2 className="pass-name">{season.name}</h2>
      <p className="setting-hint">
        {t('Week {n} of {all}', { n: week, all: weeks })}
        <br />
        {t('Ends {date}', { date: new Date(season.endsAt).toLocaleDateString(getLang(), { dateStyle: 'medium' }) })}
      </p>
      <p className="pass-xp" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(season.xp, total)} aria-label={t('Season XP')}>
        <span className="stat-num">{season.xp}</span> {t('XP')}
        <span className="pass-xp-level">{t('Level {n} of {all}', { n: level, all: season.levels.length })}</span>
      </p>
      <p className="fine-print">{next ? t('{n} XP to level {level}.', { n: next.xp - season.xp, level: level + 1 }) : t('Every level reached.')} {t('XP comes from games you finish while connected, and from achievements.')}</p>
      {open > 0 && (
        <BigButton busy={busy} onClick={onClaimAll}>
          {t('Claim {n} rewards', { n: open })}
        </BigButton>
      )}
    </section>
  );
}

/** Both tracks: the levels from 1 at the bottom, two pipes filling with the season's XP. */
export function PassTrack({ season, premiumTrack, busy, fresh, onClaim }: { season: Season; premiumTrack: boolean; busy: boolean; fresh: ReadonlySet<string>; onClaim: (level: number, track: Track) => void }) {
  const target = liquid(season);
  const [level, setLevel] = useState(() => (shown?.season === season.id ? shown.level : 0));
  const list = useRef<HTMLOListElement>(null);
  const now = reached(season);
  const [seen] = useState(() => {
    const s = load<{ season?: unknown; n?: unknown } | null>(SEEN, null);
    return s?.season === season.id && typeof s.n === 'number' ? s.n : now;
  });
  // The liquid rises to the XP once the pipes are drawn (CSS animates the height).
  useEffect(() => {
    const id = requestAnimationFrame(() => setLevel(target));
    shown = { season: season.id, level: target };
    return () => cancelAnimationFrame(id);
  }, [season.id, target]);
  useEffect(() => save(SEEN, { season: season.id, n: now }), [season.id, now]);
  // The level being worked on in view, once.
  useLayoutEffect(() => {
    const rows = list.current;
    (rows?.querySelector<HTMLElement>('.pass-row.next') ?? rows?.lastElementChild)?.scrollIntoView?.({ block: 'center' });
  }, [season.id]);

  return (
    <section className="pass-track-wrap" aria-label={t('Levels')}>
      <div className="pass-columns">
        <span className="pass-col-name free">{t('Free')}</span>
        {premiumTrack ? (
          <span className="pass-col-name premium">{t('Premium')}</span>
        ) : (
          <button type="button" className="pass-col-name premium locked" onClick={() => openPaywall('season.premium-track')} aria-label={`${t('Premium')}. ${t('Premium feature, locked. Tap to learn more.')}`}>
            {t('Premium')} <Glyph name="lock" />
          </button>
        )}
      </div>
      <div className="pass-board" style={{ '--rows': season.levels.length, '--lq': level } as CSSProperties}>
        <span className="pass-pipe free" aria-hidden="true">
          <span className="pass-liquid" />
        </span>
        <span className={`pass-pipe premium${premiumTrack ? '' : ' locked'}`} aria-hidden="true">
          <span className="pass-liquid" />
        </span>
        <ol className="pass-rows" ref={list}>
          {season.levels.map((l, i) => (
            <LevelRow key={i} level={l} index={i} season={season} premiumTrack={premiumTrack} busy={busy} fresh={fresh} lit={i >= seen && i < now} onClaim={(track) => onClaim(i, track)} />
          ))}
        </ol>
      </div>
    </section>
  );
}

export function LevelRow({
  level,
  index,
  season,
  premiumTrack,
  busy,
  fresh = new Set(),
  lit = false,
  onClaim,
}: {
  level: Level;
  index: number;
  season: Season;
  premiumTrack: boolean;
  busy: boolean;
  fresh?: ReadonlySet<string>;
  /** Reached since the pass was last seen: the node lights up once. */
  lit?: boolean;
  onClaim: (track: Track) => void;
}) {
  const done = season.xp >= level.xp;
  const next = !done && (index === 0 || season.xp >= season.levels[index - 1].xp);
  const cell = (track: Track) => {
    const r = level[track];
    if (!r) return <span className={`pass-cell ${track} empty`} />;
    const name = rewardName(r);
    const rarity = r.rarity ? ` ${r.rarity}` : '';
    const key = `${index}:${track}`;
    if (track === 'premium' && !premiumTrack)
      return (
        <button type="button" className={`pass-cell premium premium-locked${rarity}`} onClick={() => openPaywall('season.premium-track')} aria-label={`${name}. ${t('Premium feature, locked. Tap to learn more.')}`}>
          <span className="pass-cell-name">{name}</span>
          <span className="pass-cell-state">
            <Glyph name="lock" /> {t('Premium')}
          </span>
        </button>
      );
    if (season.claims.has(key))
      return (
        <span className={`pass-cell ${track} claimed${rarity}${fresh.has(key) ? ' just' : ''}`}>
          <span className="pass-cell-name">{name}</span>
          <span className="pass-cell-state">{t('Claimed')} ✓</span>
        </span>
      );
    return done ? (
      <button type="button" className={`pass-cell ${track} ready${rarity}`} disabled={busy} onClick={() => onClaim(track)}>
        <span className="pass-cell-name">{name}</span>
        <span className="pass-cell-state">{t('Claim')}</span>
      </button>
    ) : (
      <span className={`pass-cell ${track}${rarity}`}>
        <span className="pass-cell-name">{name}</span>
        <span className="pass-cell-state">{t('{n} XP', { n: level.xp })}</span>
      </span>
    );
  };
  return (
    <li className={`pass-row${done ? ' done' : ''}${next ? ' next' : ''}`} aria-label={`${t('Level {n}', { n: index + 1 })}, ${t('{n} XP', { n: level.xp })}`}>
      {cell('free')}
      <span className={`pass-node${lit ? ' lit' : ''}`} aria-hidden="true">
        {index + 1}
      </span>
      {cell('premium')}
    </li>
  );
}

/** #/hub/pass: the Season Pass as a Hub page (the same as the page left of home). */
export default function SeasonPass() {
  return (
    <HubPage title={t('Season Pass')}>
      <PassBody />
    </HubPage>
  );
}
