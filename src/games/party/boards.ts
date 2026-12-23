import { tx } from '../../i18n';
import { load, save } from '../../lib/storage';
import { field, FIELDS, type Field, type FieldKind } from './fields';
import type { GlyphName } from '../../lib/glyphs';

/** A cell of the board's map: x across, y away from the start (in field widths). */
export interface Cell {
  x: number;
  y: number;
}

export const cellKey = (c: Cell) => `${c.x},${c.y}`;

/** Where a field lies in the snake below, and whether it's the one field between two rows. */
export interface Spot extends Cell {
  link: boolean;
}

/**
 * The path as a snake: a row across, one field up at its end, the next row back the other way, and
 * so on, away from the start. (How the board the game comes with is laid out.)
 */
export function layout(count: number, cols: number): Spot[] {
  const out: Spot[] = [];
  let x = 0;
  let y = 0;
  let dir = 1;
  let link = false;
  while (out.length < count) {
    out.push({ x, y, link });
    if (link) {
      y += 1;
      dir = -dir;
      link = false;
    } else if (x + dir >= 0 && x + dir < cols) {
      x += dir;
    } else {
      y += 1;
      link = true;
    }
  }
  return out;
}

export type ThemeId = 'classic' | 'beach' | 'alpine';

export interface Theme {
  /** The board's colour near the start and far away at the finish. */
  near: string;
  far: string;
  water: string;
}

export const THEMES: Record<ThemeId, Theme> = {
  classic: { near: '#f1ebdf', far: '#d9cdf2', water: '#5aa7e6' },
  // The Premium board packs' own worlds.
  beach: { near: '#f6e3b4', far: '#9fdcd8', water: '#2fb6c8' },
  alpine: { near: '#eef3f8', far: '#b9c9e6', water: '#7fb2e5' },
};

/**
 * A board: a map of cells. The fields lie on a path through it (start to finish, each next to the
 * one before), water lies on some cells (a field on water is a bridge over it), and the mole's
 * tunnels run under others.
 */
export interface Board {
  id: string;
  /** English for the board the game comes with (render with t()); a custom board's own name. */
  name: string;
  theme: ThemeId;
  /** The map's size in cells. */
  cols: number;
  rows: number;
  fields: Field[];
  /** Where each field lies, in the order they're walked. */
  spots: Cell[];
  water: Cell[];
  tunnels: Cell[];
  /** Made in the editor. */
  custom?: boolean;
  /** Its picture in the list of boards (else its theme's). */
  icon?: GlyphName;
  /** A board from a Premium board pack. */
  premium?: boolean;
}

/** What a jump needs to know about a board. */
export type Geometry = Pick<Board, 'spots' | 'water' | 'tunnels'>;

const STEPS: Cell[] = [
  { x: 0, y: -1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
];

/**
 * Where a bridge back or the mole's tunnel on field `i` takes you, or null if there's nowhere to go
 * from there. A bridge crosses the water next to the field, straight over it, to a field before
 * this one on the other side. A tunnel starts next to the field and leads, cell by cell (round
 * corners too), to the field furthest back that it touches.
 */
export function jumpTarget(board: Geometry, i: number, kind: FieldKind): number | null {
  const s = board.spots[i];
  if (!s) return null;
  const at = new Map(board.spots.map((c, k) => [cellKey(c), k]));
  if (kind === 'back-bridge' || kind === 'fwd-bridge') {
    // Back: to a field before this one; ahead: to one after it.
    const ahead = kind === 'fwd-bridge';
    const wet = new Set(board.water.map(cellKey));
    for (const d of STEPS) {
      let k = 1;
      while (wet.has(cellKey({ x: s.x + d.x * k, y: s.y + d.y * k })) && k < 30) k++;
      if (k === 1) continue;
      const j = at.get(cellKey({ x: s.x + d.x * k, y: s.y + d.y * k }));
      if (j != null && (ahead ? j > i : j < i)) return j;
    }
    return null;
  }
  if (kind === 'mole') {
    const tunnel = new Set(board.tunnels.map(cellKey));
    const seen = new Set<string>();
    const queue = STEPS.map((d) => ({ x: s.x + d.x, y: s.y + d.y })).filter((c) => tunnel.has(cellKey(c)));
    let best: number | null = null;
    while (queue.length) {
      const c = queue.shift()!;
      const k = cellKey(c);
      if (seen.has(k)) continue;
      seen.add(k);
      for (const d of STEPS) {
        const n = { x: c.x + d.x, y: c.y + d.y };
        const j = at.get(cellKey(n));
        if (j != null && j < i && (best == null || j < best)) best = j;
        if (tunnel.has(cellKey(n)) && !seen.has(cellKey(n))) queue.push(n);
      }
    }
    return best;
  }
  return null;
}

/** The fields that take you somewhere else (and so need somewhere to go). */
export const isJump = (kind: FieldKind | undefined) => kind === 'back-bridge' || kind === 'fwd-bridge' || kind === 'mole';

/** Every bridge back and tunnel on a board: field → where it takes you. */
export function jumps(board: Geometry & Pick<Board, 'fields'>): Record<number, number> {
  const out: Record<number, number> = {};
  board.fields.forEach((f, i) => {
    const to = jumpTarget(board, i, f.kind);
    if (to != null) out[i] = to;
  });
  return out;
}

const F = (kind: FieldKind, n?: number) => field(kind, n);

/** The board the game comes with: a snake of 48 fields with every kind on it, two rivers, a tunnel. */
function classic(): Board {
  const fields = [
    F('start'), F('shots', 1), F('shots', 2), F('rule'), F('ex'), F('bridge', 0),
    F('give', 2), F('rps'), F('ace'), F('clock', 0), F('waterfall'), F('safe'),
    F('twins'), F('fwd-bridge'), F('leader'), F('snus'), F('seats'), F('bridge', 1),
    F('chance'), F('reverse'), F('double'), F('back-bridge'), F('choose'), F('tschick'),
    F('three-six-nine'), F('age', 1), F('duel'), F('silence'), F('mole'), F('roll-again'),
    F('shop'), F('prison'), F('cheek'), F('toilet'), F('give', 5), F('shots', 3),
    F('snail'), F('roll-back'), F('girls'), F('boys'), F('swap-drink'), F('mate'),
    F('hands'), F('clock', 1), F('age', 0), F('mystery'), F('tschick'), F('goal'),
  ];
  const cols = 7;
  // The snake five wide, with a free column on either side.
  const spots = layout(fields.length, 5).map((s) => ({ x: s.x + 1, y: s.y }));
  const water: Cell[] = [];
  // A river right across under each bridge.
  for (const y of [1, 5]) for (let x = 0; x < cols; x++) water.push({ x, y });
  // The mole's tunnel: down the right-hand side from field 28 to field 16.
  const tunnels = [8, 7, 6, 5, 4].map((y) => ({ x: 6, y }));
  return { id: 'classic', name: tx('Classic'), theme: 'classic', cols, rows: spots[spots.length - 1].y + 2, fields, spots, water, tunnels };
}

/** The second board: the group fields (who's single, who's tallest …), word games and a road home. */
function houseParty(): Board {
  const fields = [
    F('start'), F('cheers', 2), F('black'), F('never'), F('shots', 1), F('battery'),
    F('height', 0), F('dare'), F('rps'), F('tattoo'), F('hydrate'), F('lie'),
    F('give', 3), F('eyes', 0), F('reflex', 0), F('nohands'), F('category'), F('couples', 0),
    F('ace'), F('smokers'), F('home'), F('roll-again'), F('hair', 0), F('chug', 5),
    F('rhyme'), F('glasses'), F('neighbors'), F('waterfall'), F('height', 1), F('stare'),
    F('hair', 1), F('reflex', 1), F('eyes', 1), F('couples', 1), F('safe'), F('chug', 10),
    F('cheers', 3), F('ex'), F('goal'),
  ];
  const spots = layout(fields.length, 5).map((s) => ({ x: s.x + 1, y: s.y }));
  return { id: 'house-party', name: tx('House party'), icon: 'music', theme: 'classic', cols: 7, rows: spots[spots.length - 1].y + 2, fields, spots, water: [], tunnels: [] };
}

/** The Beach bar pack: a sunny board by the water, the group and word games. */
function beachBar(): Board {
  const fields = [
    F('start'), F('cheers', 2), F('hydrate'), F('rps'), F('give', 2), F('dare'),
    F('never'), F('roll-again'), F('twins'), F('safe'), F('category'), F('lie'),
    F('mate'), F('give', 3), F('reflex', 0), F('rhyme'), F('shop'), F('chance'),
    F('double'), F('eyes', 0), F('glasses'), F('roll-back'), F('reverse'), F('couples', 0),
    F('stare'), F('mystery'), F('hydrate'), F('duel'), F('hands'), F('choose'),
    F('reflex', 1), F('safe'), F('cheers', 3), F('goal'),
  ];
  const spots = layout(fields.length, 5).map((s) => ({ x: s.x + 1, y: s.y }));
  const water: Cell[] = [];
  for (let y = 2; y <= 3; y++) for (const x of [0, 6]) water.push({ x, y });
  return { id: 'beach-bar', name: tx('Beach bar'), icon: 'water', theme: 'beach', premium: true, cols: 7, rows: spots[spots.length - 1].y + 2, fields, spots, water, tunnels: [] };
}

/** The Ski hut pack: a long way up with the quick games and the seat swaps. */
function skiHut(): Board {
  const fields = [
    F('start'), F('rule'), F('give', 2), F('seats'), F('three-six-nine'), F('safe'),
    F('leader'), F('silence'), F('roll-again'), F('age', 0), F('ace'), F('hydrate'),
    F('swap-drink'), F('clock', 0), F('choose'), F('snail'), F('prison'), F('double'),
    F('girls'), F('boys'), F('rps'), F('waterfall'), F('roll-back'), F('chance'),
    F('mate'), F('age', 1), F('clock', 1), F('give', 3), F('hands'), F('mystery'),
    F('safe'), F('reverse'), F('duel'), F('cheers', 2), F('goal'),
  ];
  const spots = layout(fields.length, 5).map((s) => ({ x: s.x + 1, y: s.y }));
  return { id: 'ski-hut', name: tx('Ski hut'), icon: 'star', theme: 'alpine', premium: true, cols: 7, rows: spots[spots.length - 1].y + 2, fields, spots, water: [], tunnels: [] };
}

/** The boards everyone has (keep this list short: one or two, master spec 6.18). */
export const BOARDS: Board[] = [classic(), houseParty()];
export const FREE_BOARD_IDS = BOARDS.map((b) => b.id);
/** The Premium board packs. */
export const PREMIUM_BOARDS: Board[] = [beachBar(), skiHut()];

/** Room for a board of your own. */
export const MAX_COLS = 7;
export const MAX_ROWS = 30;
/** Start, finish and at least this many fields between them. */
export const MIN_FIELDS = 8;

/* ---------- Boards made in the editor ---------- */

const KEY = 'party-boards';

interface Stored {
  id: string;
  name: string;
  cols: number;
  rows: number;
  path: { x: number; y: number; kind: FieldKind; n?: number }[];
  water: [number, number][];
  tunnels: [number, number][];
}

/** Boards saved before they had their own map: the fields of the board the game came with. */
interface StoredOld {
  id: string;
  name: string;
  base: string;
  fields: Field[];
}

const inside = (c: Cell, cols: number, rows: number) => Number.isInteger(c.x) && Number.isInteger(c.y) && c.x >= 0 && c.y >= 0 && c.x < cols && c.y < rows;

/** A board to play as it was saved, or null if it's damaged: its path broken, off the map, too short. */
export function fromStored(raw: unknown): Board | null {
  const s = raw as Partial<Stored & StoredOld> | null;
  if (!s || typeof s.id !== 'string') return null;
  const name = String(s.name || '').slice(0, 40);
  const base = BOARDS[0];
  // Old: the board the game came with, its fields changed.
  if (Array.isArray(s.fields) && !Array.isArray(s.path)) {
    if (s.fields.length !== base.fields.length) return null;
    return check({ ...base, id: s.id, name, custom: true, fields: s.fields });
  }
  const cols = Math.min(MAX_COLS, Math.max(3, Number(s.cols) || 0));
  const rows = Math.min(MAX_ROWS, Math.max(4, Number(s.rows) || 0));
  if (!Array.isArray(s.path)) return null;
  const spots = s.path.map((p) => ({ x: p?.x, y: p?.y }));
  const cells = (list: unknown) => (Array.isArray(list) ? list : []).map((c) => ({ x: (c as number[] | null)?.[0] as number, y: (c as number[] | null)?.[1] as number })).filter((c) => inside(c, cols, rows));
  const fields = s.path.map((p) => ({ kind: p?.kind, n: p?.n }) as Field);
  return check({ id: s.id, name, theme: 'classic', cols, rows, spots, fields, water: cells(s.water), tunnels: cells(s.tunnels), custom: true });
}

/** A board made sound: its path whole, start and finish at its ends, no jump that leads nowhere. */
function check(b: Board): Board | null {
  const seen = new Set<string>();
  for (let i = 0; i < b.spots.length; i++) {
    const c = b.spots[i];
    if (!inside(c, b.cols, b.rows) || seen.has(cellKey(c))) return null;
    seen.add(cellKey(c));
    const p = b.spots[i - 1];
    if (p && Math.abs(p.x - c.x) + Math.abs(p.y - c.y) !== 1) return null;
  }
  if (b.spots.length < MIN_FIELDS || b.fields.length !== b.spots.length) return null;
  const last = b.spots.length - 1;
  const fields = b.fields.map((f, i) => {
    if (i === 0) return field('start');
    if (i === last) return field('goal');
    if (!f || !(f.kind in FIELDS) || f.kind === 'start' || f.kind === 'goal') return field('safe');
    return field(f.kind, f.n);
  });
  // Tunnels run beside the path, not under it.
  const tunnels = b.tunnels.filter((c) => !seen.has(cellKey(c)));
  const board = { ...b, fields, tunnels };
  board.fields = fields.map((f, i) => (isJump(f.kind) && jumpTarget(board, i, f.kind) == null ? field('safe') : f));
  return board;
}

export function customBoards(): Board[] {
  const raw = load<unknown>(KEY, []);
  return Array.isArray(raw) ? raw.map(fromStored).filter((b): b is Board => !!b) : [];
}

export const toStored = (b: Board): Stored => ({
  id: b.id,
  name: b.name,
  cols: b.cols,
  rows: b.rows,
  path: b.spots.map((c, i) => ({ x: c.x, y: c.y, kind: b.fields[i].kind, ...(b.fields[i].n != null ? { n: b.fields[i].n } : {}) })),
  water: b.water.map((c) => [c.x, c.y]),
  tunnels: b.tunnels.map((c) => [c.x, c.y]),
});

export function saveBoard(b: Board) {
  save(KEY, [...customBoards().filter((x) => x.id !== b.id), b].map(toStored));
}

export function deleteBoard(id: string) {
  save(KEY, customBoards().filter((b) => b.id !== id).map(toStored));
}

export const allBoards = () => [...BOARDS, ...PREMIUM_BOARDS, ...customBoards()];

/*
 * Boards of your own are Premium. What was saved before that (in an app without Premium) stays
 * free for good: the first time this app version opens Party, it notes the boards and drafts
 * there are. A legacy board is free to play; a legacy draft is free to open, finish (into a free
 * board) and play. Deleting is always free. Nothing is ever deleted by this; a board made with
 * Premium waits, locked, if Premium ends.
 *
 * This is a compatibility aid on the phone, not a security boundary: someone editing their own
 * storage can free their own boards on their own phone, nothing more. It never unlocks another
 * Premium feature, and the server never trusts it (sharing and loading are checked there).
 */
const LEGACY = 'party-legacy';

interface Legacy {
  v: 2;
  boards: string[];
  drafts: string[];
}

const strings = (list: unknown) => (Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : []);

/** The notes as stored; a list (v1: boards only) or anything damaged counts for what it clearly says, else nothing. */
function readLegacy(): Legacy {
  const raw = load<unknown>(LEGACY, null);
  if (Array.isArray(raw)) return { v: 2, boards: strings(raw), drafts: [] };
  const r = raw as Partial<Legacy> | null;
  return { v: 2, boards: strings(r?.boards), drafts: strings(r?.drafts) };
}

/** Once: note the boards and drafts already saved as legacy (later starts change nothing). */
export function markLegacy() {
  // Only when nothing is stored at all: a damaged note (even one that isn't JSON) counts as none, never as "mark everything".
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(`prost:${LEGACY}`);
  } catch {
    return;
  }
  if (stored == null) save(LEGACY, { v: 2, boards: customBoards().map((b) => b.id), drafts: drafts().map((d) => d.id) } satisfies Legacy);
}

/** A board anyone may play: the game's own, or one saved (or finished from a draft saved) before boards of your own were Premium. */
export const freeToPlay = (b: Board) => !b.custom || readLegacy().boards.includes(b.id);

/** A draft anyone may open and finish: one saved before boards of your own were Premium. */
export const mayOpenDraft = (id: string) => readLegacy().drafts.includes(id);

/**
 * A draft was finished into a board: a legacy draft's board is legacy too, and the draft's own
 * grandfathering is used up (it can't be finished again into more free boards).
 */
export function finishDraft(draftId: string, boardId: string) {
  const legacy = readLegacy();
  if (!legacy.drafts.includes(draftId)) return;
  save(LEGACY, { v: 2, boards: [...new Set([...legacy.boards, boardId])], drafts: legacy.drafts.filter((id) => id !== draftId) } satisfies Legacy);
}

/**
 * A board not finished yet, kept to go on with later: the map as drawn, fields maybe still empty
 * (null), no finish yet. `base` is the board it changes (none: a new one).
 */
export interface Draft {
  id: string;
  base?: string;
  name: string;
  rows: number;
  spots: Cell[];
  kinds: (Field | null)[];
  water: Cell[];
  tunnels: Cell[];
}

const DRAFTS = 'party-drafts';

/** The drafts as saved, any that make no sense left out. */
export function drafts(): Draft[] {
  const raw = load<unknown>(DRAFTS, []);
  if (!Array.isArray(raw)) return [];
  const cell = (c: unknown) => {
    const p = c as Cell;
    return p && Number.isInteger(p.x) && Number.isInteger(p.y) && inside(p, MAX_COLS, MAX_ROWS) ? { x: p.x, y: p.y } : null;
  };
  const cells = (list: unknown) => (Array.isArray(list) ? list.map(cell).filter((c): c is Cell => !!c) : []);
  return raw
    .filter((d): d is Draft => !!d && typeof (d as Draft).id === 'string' && Array.isArray((d as Draft).spots))
    .map((d) => {
      const spots = cells(d.spots);
      const kinds = spots.map((_, i) => {
        const f = Array.isArray(d.kinds) ? d.kinds[i] : null;
        return f && f.kind in FIELDS ? field(f.kind, f.n) : null;
      });
      return { id: d.id, base: typeof d.base === 'string' ? d.base : undefined, name: String(d.name || '').slice(0, 40), rows: Math.min(MAX_ROWS, Math.max(4, Number(d.rows) || 10)), spots, kinds, water: cells(d.water), tunnels: cells(d.tunnels) };
    });
}

export function saveDraft(d: Draft) {
  save(DRAFTS, [...drafts().filter((x) => x.id !== d.id), d]);
}

export function deleteDraft(id: string) {
  save(DRAFTS, drafts().filter((d) => d.id !== id));
}
