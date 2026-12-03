import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_TRASH, START_SIZE, type TrashRules } from './logic';

/*
 * Trash's Premium options (master spec 6.14): Jack and King rules, Speed and Chaos Trash, the
 * starting setup (slots each), a tournament, and presets. Classic Trash stays free.
 */

export { CLASSIC_TRASH, type TrashRules };
export const START = { min: 4, max: START_SIZE };

export function cleanTrash(raw: unknown): TrashRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof TrashRules, unknown>>;
  const n = r.start;
  return {
    start: typeof n === 'number' && Number.isFinite(n) ? Math.min(START.max, Math.max(START.min, Math.round(n))) : CLASSIC_TRASH.start,
    jack: r.jack === 'keep' || r.jack === 'dead' ? r.jack : 'wild',
    kings: r.kings === 'wild' ? 'wild' : 'dead',
    mode: r.mode === 'speed' || r.mode === 'chaos' ? r.mode : 'classic',
  };
}

/** What may be played: rules, setup and modes each with their feature; classic without Premium. */
export function allowedTrash(raw: unknown, unlocked: (id: FeatureId) => boolean): TrashRules {
  const r = cleanTrash(raw);
  const rules = unlocked('trash.rules');
  return {
    start: unlocked('trash.setup') ? r.start : CLASSIC_TRASH.start,
    jack: rules ? r.jack : CLASSIC_TRASH.jack,
    kings: rules ? r.kings : CLASSIC_TRASH.kings,
    mode: r.mode !== 'classic' && unlocked('trash.modes') ? r.mode : 'classic',
  };
}

export const isClassic = (r: TrashRules) => JSON.stringify(r) === JSON.stringify(CLASSIC_TRASH);
