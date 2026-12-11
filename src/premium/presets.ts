import { load, save } from '../lib/storage';

/*
 * Presets: a game's saved custom setup (rules, a deck, a ride, a challenge…), versioned so a preset
 * from a newer app, or for another game, is refused with a reason instead of breaking a game.
 * Each game brings its own `data` check; this file only knows the envelope. Kept on the phone
 * (and in its backup); shared through the backend (net/cloud.ts shareContent, Premium only).
 */

export interface Preset<T> {
  v: 1;
  id: string;
  /** The game's id (registry). */
  game: string;
  /** What it is within the game, e.g. 'rules', 'deck', 'ride'. */
  kind: string;
  name: string;
  data: T;
  updatedAt: number;
}

export interface PresetSpec<T> {
  game: string;
  kind: string;
  /** The game's own check of `data`: a clean copy, or null when it's not usable. */
  data: (raw: unknown) => T | null;
}

export class PresetError extends Error {
  constructor(readonly kind: 'version' | 'game' | 'shape') {
    super(kind);
  }
}

const NAME_MAX = 40;
const PER_KIND = 50;
const KEY = 'presets';

/** A preset as the game can use it, or why not. */
export function importPreset<T>(raw: unknown, spec: PresetSpec<T>): Preset<T> {
  const p = raw as Partial<Preset<unknown>> | null;
  if (!p || typeof p !== 'object') throw new PresetError('shape');
  if (p.v !== 1) throw new PresetError('version');
  if (p.game !== spec.game || p.kind !== spec.kind) throw new PresetError('game');
  const data = spec.data(p.data);
  const name = typeof p.name === 'string' ? p.name.trim().slice(0, NAME_MAX) : '';
  if (data == null || !name || typeof p.id !== 'string') throw new PresetError('shape');
  return { v: 1, id: p.id, game: spec.game, kind: spec.kind, name, data, updatedAt: Number(p.updatedAt) || 0 };
}

export function cleanPreset<T>(raw: unknown, spec: PresetSpec<T>): Preset<T> | null {
  try {
    return importPreset(raw, spec);
  } catch {
    return null;
  }
}

/** Everything saved (any game), as stored: shape only checked loosely; games check their own data. */
function all(): Preset<unknown>[] {
  const raw = load<{ v?: number; items?: unknown } | null>(KEY, null);
  if (!raw || raw.v !== 1 || !Array.isArray(raw.items)) return [];
  return raw.items.filter((p): p is Preset<unknown> => !!p && typeof p === 'object' && typeof p.id === 'string' && typeof p.game === 'string' && typeof p.kind === 'string');
}
const store = (items: Preset<unknown>[]) => save(KEY, { v: 1, items });

export const listPresets = (game: string, kind: string) => all().filter((p) => p.game === game && p.kind === kind);

/** Adds or replaces (by id). False when the game already has the most presets of this kind. */
export function savePreset(p: Preset<unknown>): boolean {
  const items = all();
  const i = items.findIndex((x) => x.id === p.id);
  if (i < 0 && items.filter((x) => x.game === p.game && x.kind === p.kind).length >= PER_KIND) return false;
  const next = { ...p, name: p.name.trim().slice(0, NAME_MAX), updatedAt: Date.now() };
  if (i < 0) items.push(next);
  else items[i] = next;
  store(items);
  return true;
}

export function renamePreset(id: string, name: string) {
  const clean = name.trim().slice(0, NAME_MAX);
  if (clean) store(all().map((p) => (p.id === id ? { ...p, name: clean, updatedAt: Date.now() } : p)));
}

export const deletePreset = (id: string) => store(all().filter((p) => p.id !== id));
