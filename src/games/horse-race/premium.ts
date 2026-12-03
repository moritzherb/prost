import type { FeatureId } from '../../premium/catalog';
import { DEFAULT_ROWS, ROW_OPTIONS, STAKE_MAX } from './logic';

/*
 * Horse Race's Premium options (master spec 6.13): the track from 3 to 12 rows and fewer side
 * cards (horse-race.settings, presets of the whole race too); Championship and Mystery Race
 * (horse-race.modes); points instead of sips and a lower most-a-stake-can-be (horse-race.betting).
 * Betting never adds alcohol: a stake stays at most the classic 10 sips, and a Championship is
 * played for points only, as is a track past 8 rows. Track lengths 5 to 8 with a side card in every row stay free.
 */

export interface RaceRules {
  rows: number;
  /** Side cards on the track, 0 to `rows` (classic: one per row). */
  sides: number;
  mode: 'classic' | 'championship' | 'mystery';
  /** Championship: how many races. */
  races: 3 | 5;
  betting: 'sips' | 'points';
  /** The most anyone can stake, 1 to 10. */
  maxStake: number;
}

export const ROWS = { min: 3, max: 12 };
/** The longest free track: past it, a race is played for points. */
export const FREE_MAX_ROWS = ROW_OPTIONS[ROW_OPTIONS.length - 1];
export const CLASSIC_RACE: RaceRules = { rows: DEFAULT_ROWS, sides: DEFAULT_ROWS, mode: 'classic', races: 3, betting: 'sips', maxStake: STAKE_MAX };
const MODES = ['classic', 'championship', 'mystery'] as const;

const int = (n: unknown, min: number, max: number, fallback: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback);

export function cleanRace(raw: unknown): RaceRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof RaceRules, unknown>>;
  const rows = int(r.rows, ROWS.min, ROWS.max, DEFAULT_ROWS);
  return {
    rows,
    sides: int(r.sides, 0, rows, rows),
    mode: MODES.includes(r.mode as RaceRules['mode']) ? (r.mode as RaceRules['mode']) : 'classic',
    races: r.races === 5 ? 5 : 3,
    betting: r.betting === 'points' ? 'points' : 'sips',
    maxStake: int(r.maxStake, 1, STAKE_MAX, STAKE_MAX),
  };
}

export function allowedRace(raw: unknown, unlocked: (id: FeatureId) => boolean): RaceRules {
  const r = cleanRace(raw);
  const settings = unlocked('horse-race.settings');
  // Free: the track lengths that were always there, a side card in every row.
  const rows = settings ? r.rows : Math.min(Math.max(r.rows, ROW_OPTIONS[0]), ROW_OPTIONS[ROW_OPTIONS.length - 1]);
  const modes = unlocked('horse-race.modes');
  const betting = unlocked('horse-race.betting');
  const mode = modes ? r.mode : 'classic';
  return {
    rows,
    sides: settings ? r.sides : rows,
    mode,
    races: modes ? r.races : 3,
    // A Championship, or a track past the free 8 rows (a side card gives out its row number), is
    // played for points: Premium never means more drinking.
    betting: mode === 'championship' || rows > FREE_MAX_ROWS ? 'points' : betting ? r.betting : 'sips',
    maxStake: betting ? r.maxStake : STAKE_MAX,
  };
}

export const isClassic = (r: RaceRules) => JSON.stringify(r) === JSON.stringify(CLASSIC_RACE);
/** The most a stake can be in this race. */
export const stakeMax = (r: RaceRules) => r.maxStake;
