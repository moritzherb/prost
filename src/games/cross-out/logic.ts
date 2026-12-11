import { fairIndex } from '../../lib/random';

/*
 * Cross Out, for a room (every player on their own phone). Everyone has a grid of tiles to cross
 * out; above it all lies one board with the numbers mixed up. The caller names a number that isn't
 * circled yet and crosses out tiles until another player finds that number on the board and circles
 * it. The finder calls next. Whoever crosses out their whole grid first wins.
 *
 * The host phone keeps the game: every phone sends what it did (call, crosses, circle) and the host
 * takes only what the game allows at that moment, so two finders can't both be first.
 */

export const NUMBER_CHOICES = [36, 64, 100] as const;
export const TILE_CHOICES = [9, 16, 25] as const;
export type Numbers = (typeof NUMBER_CHOICES)[number];
export type Tiles = (typeof TILE_CHOICES)[number];

export interface Setup {
  numbers: Numbers;
  tiles: Tiles;
}
export const DEFAULT_SETUP: Setup = { numbers: 100, tiles: 16 };

export interface Contestant {
  id: string;
  name: string;
  color: string;
}
export interface CrossPlayer extends Contestant {
  /** Tiles crossed out, by index in the player's grid. */
  crossed: number[];
}

export interface Game {
  setup: Setup;
  /** board[cell] is the number written in that cell (1…setup.numbers, mixed up). */
  board: number[];
  /** Numbers already found and circled, in the order they were found. */
  circled: number[];
  players: CrossPlayer[];
  /** Whoever names the next number, or is crossing out while the others look for it. */
  caller: string;
  /** 'call': the caller picks a number. 'hunt': the others look for it, the caller crosses out. */
  phase: 'call' | 'hunt';
  called: number | null;
  /** Who found the last number (for a word on the screens). */
  finder: string | null;
  /** Everyone who won (more than one only when the board runs out on a tie). Empty while playing. */
  winners: string[];
}

export type Action = { k: 'call'; n: number } | { k: 'cross'; tiles: number[] } | { k: 'circle'; n: number } | { k: 'skip' };

export const side = (count: number) => Math.round(Math.sqrt(count));

function shuffled(n: number, rnd: (n: number) => number) {
  const a = Array.from({ length: n }, (_, i) => i + 1);
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function newGame(setup: Setup, crew: Contestant[], rnd: (n: number) => number = fairIndex): Game {
  const players = crew.map((p) => ({ id: p.id, name: p.name, color: p.color, crossed: [] }));
  return {
    setup,
    board: shuffled(setup.numbers, rnd),
    circled: [],
    players,
    caller: players[rnd(players.length)]?.id ?? '',
    phase: 'call',
    called: null,
    finder: null,
    winners: [],
  };
}

/** A new board for the same players and setup; whoever won the last one calls first. */
export const again = (g: Game, rnd: (n: number) => number = fairIndex): Game => ({ ...newGame(g.setup, g.players, rnd), caller: g.winners[0] ?? g.caller });

/** Someone who joined the room mid-game plays from now on (with an empty grid). */
export function addPlayers(g: Game, crew: Contestant[]): Game {
  const fresh = crew.filter((p) => !g.players.some((q) => q.id === p.id));
  return fresh.length ? { ...g, players: [...g.players, ...fresh.map((p) => ({ id: p.id, name: p.name, color: p.color, crossed: [] }))] } : g;
}

/** The next player round the table after `id` who is still here (`online`), else after it in order. */
function nextAfter(g: Game, id: string, online: (id: string) => boolean) {
  const i = g.players.findIndex((p) => p.id === id);
  for (let k = 1; k <= g.players.length; k++) {
    const p = g.players[(i + k) % g.players.length];
    if (p.id !== id && online(p.id)) return p.id;
  }
  return g.players[(i + 1) % g.players.length]?.id ?? id;
}

const over = (g: Game) => g.winners.length > 0;

/** The board ran out before anyone was done: most tiles crossed out wins. */
function boardOut(g: Game): Game {
  const most = Math.max(...g.players.map((p) => p.crossed.length));
  return { ...g, phase: 'call', called: null, winners: g.players.filter((p) => p.crossed.length === most).map((p) => p.id) };
}

/**
 * What one phone did, as the host takes it: only what the game allows from that player right now.
 * Anything else leaves the game as it was (same object).
 */
export function applyAction(g: Game, from: string, a: Action, online: (id: string) => boolean = () => true): Game {
  if (over(g)) return g;
  const me = g.players.find((p) => p.id === from);
  if (a.k === 'skip') {
    // The host moves the game on when the caller has gone, or nobody is left to look.
    return { ...g, caller: nextAfter(g, g.caller, online), phase: 'call', called: null };
  }
  if (!me) return g;
  if (a.k === 'call') {
    if (g.phase !== 'call' || from !== g.caller) return g;
    if (!Number.isInteger(a.n) || a.n < 1 || a.n > g.setup.numbers || g.circled.includes(a.n)) return g;
    return { ...g, phase: 'hunt', called: a.n, finder: null };
  }
  if (a.k === 'cross') {
    // Crosses count only while this player's number is being looked for.
    if (g.phase !== 'hunt' || from !== g.caller || !Array.isArray(a.tiles)) return g;
    const add = a.tiles.filter((t) => Number.isInteger(t) && t >= 0 && t < g.setup.tiles && !me.crossed.includes(t));
    if (!add.length) return g;
    const crossed = [...me.crossed, ...new Set(add)];
    const next = { ...g, players: g.players.map((p) => (p.id === from ? { ...p, crossed } : p)) };
    return crossed.length >= g.setup.tiles ? { ...next, winners: [from] } : next;
  }
  // circle
  if (g.phase !== 'hunt' || from === g.caller || a.n !== g.called) return g;
  const next: Game = { ...g, circled: [...g.circled, a.n], caller: from, finder: from, phase: 'call', called: null };
  return next.circled.length >= g.setup.numbers ? boardOut(next) : next;
}

export const ranking = (g: Game) =>
  [...g.players]
    .sort((a, b) => b.crossed.length - a.crossed.length)
    .map((p, _i, all) => ({ ...p, place: 1 + all.filter((q) => q.crossed.length > p.crossed.length).length }));

/** A saved or received game, checked; null when it isn't one. */
export function cleanGame(raw: unknown): Game | null {
  const g = raw as Game | null;
  if (!g || typeof g !== 'object' || !Array.isArray(g.board) || !Array.isArray(g.players) || !Array.isArray(g.circled)) return null;
  if (!NUMBER_CHOICES.includes(g.setup?.numbers) || !TILE_CHOICES.includes(g.setup?.tiles) || g.board.length !== g.setup.numbers) return null;
  if (g.phase !== 'call' && g.phase !== 'hunt') return null;
  return { ...g, winners: Array.isArray(g.winners) ? g.winners : [], players: g.players.map((p) => ({ ...p, crossed: Array.isArray(p.crossed) ? p.crossed : [] })) };
}

/* ---------------- Reading strokes ---------------- */

/** A point of a stroke, in the drawing surface's own units (any scale). */
export interface Pt {
  x: number;
  y: number;
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const length = (s: Pt[]) => s.reduce((sum, p, i) => (i ? sum + dist(s[i - 1], p) : 0), 0);

/** Where two segments meet, or null. */
function meet(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  if (Math.abs(den) < 1e-9) return null;
  const u = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den;
  const v = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
  return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { x: a.x + u * (b.x - a.x), y: a.y + u * (b.y - a.y) } : null;
}

export type CrossVerdict = { ok: true; tile: number } | { ok: false; why: 'short' | 'bent' | 'outside' | 'diagonal' | 'miss' };

/**
 * Do two strokes make a cross in one tile of a `cols`-wide grid of `size`-sized tiles? Each line
 * must be fairly straight, run corner to corner (a diagonal, not a dash), stay inside the same tile,
 * and the two must lean opposite ways and cross near the middle. A tap or a scribble never counts.
 */
export function readCross(a: Pt[], b: Pt[], cols: number, size: number): CrossVerdict {
  if (a.length < 2 || b.length < 2) return { ok: false, why: 'short' };
  const tileOf = (p: Pt) => (p.x < 0 || p.y < 0 || p.x >= cols * size || p.y >= cols * size ? -1 : Math.floor(p.y / size) * cols + Math.floor(p.x / size));
  const tile = tileOf(a[0]);
  // A little slack round the edge: a line that just touches the next tile still counts.
  const slack = size * 0.12;
  const tx = (tile % cols) * size;
  const ty = Math.floor(tile / cols) * size;
  const inside = (p: Pt) => p.x >= tx - slack && p.x <= tx + size + slack && p.y >= ty - slack && p.y <= ty + size + slack;
  if (tile < 0 || ![...a, ...b].every(inside)) return { ok: false, why: 'outside' };
  for (const s of [a, b]) {
    const chord = dist(s[0], s[s.length - 1]);
    if (chord < size * 0.5) return { ok: false, why: 'short' };
    if (length(s) > chord * 1.35) return { ok: false, why: 'bent' };
    const dx = Math.abs(s[s.length - 1].x - s[0].x);
    const dy = Math.abs(s[s.length - 1].y - s[0].y);
    if (dx < chord * 0.4 || dy < chord * 0.4) return { ok: false, why: 'diagonal' };
  }
  const slope = (s: Pt[]) => Math.sign((s[s.length - 1].x - s[0].x) * (s[s.length - 1].y - s[0].y));
  if (slope(a) === slope(b)) return { ok: false, why: 'diagonal' };
  const m = meet(a[0], a[a.length - 1], b[0], b[b.length - 1]);
  const mid = { x: tx + size / 2, y: ty + size / 2 };
  if (!m || Math.abs(m.x - mid.x) > size * 0.3 || Math.abs(m.y - mid.y) > size * 0.3) return { ok: false, why: 'miss' };
  return { ok: true, tile };
}

/** How many times the closed path goes round p (winding number). */
function winding(path: Pt[], p: Pt) {
  let w = 0;
  for (let i = 0; i < path.length; i++) {
    const a = path[i];
    const b = path[(i + 1) % path.length];
    if (a.y <= p.y) {
      if (b.y > p.y && (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y) > 0) w++;
    } else if (b.y <= p.y && (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y) < 0) w--;
  }
  return w;
}

export type CircleVerdict = { ok: true; cell: number } | { ok: false; why: 'small' | 'open' | 'none' | 'many' };

/**
 * Which cell of a `cols`-wide board of `size`-sized cells does a stroke go all the way round? The
 * loop has to close (its ends near each other) and hold exactly one cell's middle: a tap, a line or
 * a loop round two numbers says nothing.
 */
export function readCircle(s: Pt[], cols: number, rows: number, size: number): CircleVerdict {
  if (s.length < 4) return { ok: false, why: 'small' };
  const xs = s.map((p) => p.x);
  const ys = s.map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  if (Math.min(w, h) < size * 0.45) return { ok: false, why: 'small' };
  if (dist(s[0], s[s.length - 1]) > Math.hypot(w, h) * 0.4) return { ok: false, why: 'open' };
  const inside: number[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) if (winding(s, { x: (c + 0.5) * size, y: (r + 0.5) * size }) !== 0) inside.push(r * cols + c);
  if (!inside.length) return { ok: false, why: 'none' };
  if (inside.length > 1) return { ok: false, why: 'many' };
  return { ok: true, cell: inside[0] };
}
