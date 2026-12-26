import { fairIndex } from '../../lib/random';
import { CATEGORIES, VALUES, type Text } from './clues';

/*
 * Quiz Board: a few categories, five clues each, worth 200 to 1000 points. The quizmaster opens a
 * clue; it appears letter by letter (how far is part of the state, so every phone shows the same
 * and a reload carries on); once it's all there the buzzers open. The first buzz the quizmaster's
 * phone takes wins: in a room, a buzz made from an old state is refused there, so two can never both
 * win. Right: plus the value, back to the board. Wrong: minus the value, that player is out for this
 * clue, the buzzers open again; nobody left (or nobody knows): the answer is shown.
 */

export interface Contestant {
  id: string;
  name: string;
  color: string;
}

export interface Clue {
  /** Column on the board, 0…4. */
  cat: number;
  value: number;
  q: Text;
  a: Text;
}

export interface Open {
  /** Index into `clues`. */
  i: number;
  /** How much of the clue shows, 0…1000 (per mille: the same share in every language). */
  shown: number;
  /** Who buzzed and is answering now. */
  buzz: string | null;
  /** Who answered wrong on this clue (can't buzz again). */
  out: string[];
  /** The answer is shown to everyone; only "back to the board" is left. */
  answer: boolean;
}

export interface Verdict {
  /** Counts up with every verdict: each phone shows each one once. */
  n: number;
  id: string;
  right: boolean;
  value: number;
}

export interface Board {
  cats: Text[];
  clues: Clue[];
  players: Contestant[];
  scores: Record<string, number>;
  /** Clues played, by index: who got it ('' for nobody). */
  done: Record<string, string>;
  /** Who picks the next clue (the last to answer right; at first, the first player). */
  turn: string | null;
  open: Open | null;
  last: Verdict | null;
  over: boolean;
}

/** The most (a sixth column has no room for its name on a phone), and what a new board has. */
export const COLUMNS = 5;
export const MIN_COLUMNS = 2;
export const FULL = 1000;

/** What the board is made of: how many categories, and the ones chosen (by id). */
export interface Setup {
  n: number;
  cats: string[];
}
export const DEFAULT_SETUP: Setup = { n: COLUMNS, cats: [] };

export function cleanSetup(raw: unknown): Setup {
  const s = raw as Partial<Setup> | null;
  const n = Number.isInteger(s?.n) ? Math.min(COLUMNS, Math.max(MIN_COLUMNS, s!.n!)) : COLUMNS;
  const cats = CATEGORIES.map((c) => c.id).filter((c) => Array.isArray(s?.cats) && s.cats.includes(c));
  return { n, cats: cats.slice(0, n) };
}

/** A category tapped: in or out. One more than there is room for makes the board bigger, up to its most. */
export function toggleCat(s: Setup, cat: string): Setup {
  if (s.cats.includes(cat)) return { ...s, cats: s.cats.filter((c) => c !== cat) };
  if (s.cats.length >= COLUMNS) return s;
  return { n: Math.max(s.n, s.cats.length + 1), cats: [...s.cats, cat] };
}

export function newBoard(players: Contestant[], rnd: (n: number) => number = fairIndex, setup: Setup = DEFAULT_SETUP): Board {
  // The chosen categories; the places left over are drawn fairly from the others.
  const pool = CATEGORIES.filter((c) => !setup.cats.includes(c.id));
  const cats = CATEGORIES.filter((c) => setup.cats.includes(c.id)).slice(0, setup.n);
  while (cats.length < setup.n && pool.length) cats.push(pool.splice(rnd(pool.length), 1)[0]);
  const clues: Clue[] = [];
  cats.forEach((c, col) => c.clues.forEach((cl, row) => clues.push({ cat: col, value: VALUES[row], q: cl.q, a: cl.a })));
  return {
    cats: cats.map((c) => c.name),
    clues,
    players: dedupe(players),
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    done: {},
    turn: players[0]?.id ?? null,
    open: null,
    last: null,
    over: false,
  };
}

const dedupe = (ps: Contestant[]) => ps.filter((p, i) => ps.findIndex((x) => x.id === p.id) === i);

export const isDone = (b: Board, i: number) => String(i) in b.done;

/** A clue has been played: only then is there anything to end (points come with the first one). */
export const begun = (b: Board) => Object.keys(b.done).length > 0;

/** Open a clue from the board. */
export function pick(b: Board, i: number): Board {
  if (b.over || b.open || i < 0 || i >= b.clues.length || isDone(b, i)) return b;
  return { ...b, open: { i, shown: 0, buzz: null, out: [], answer: false } };
}

/** Show more of the clue (the quizmaster's phone, a step at a time). */
export function reveal(b: Board, step: number): Board {
  if (!b.open || b.open.shown >= FULL || b.open.buzz) return b;
  return { ...b, open: { ...b.open, shown: Math.min(FULL, b.open.shown + Math.max(1, Math.round(step))) } };
}

/** The whole clue at once. */
export const revealAll = (b: Board) => reveal(b, FULL);

export function canBuzz(b: Board, id: string) {
  const o = b.open;
  return !!o && !b.over && !o.answer && !o.buzz && !o.out.includes(id) && b.players.some((p) => p.id === id);
}

export function buzz(b: Board, id: string): Board {
  if (!canBuzz(b, id)) return b;
  return { ...b, open: { ...b.open!, buzz: id } };
}

/**
 * Rooms: a guest's buzz made while the host's state had moved on, put on the current state: the same
 * clue still open and nobody in first. Two buzzes at once: the first to reach the host answers.
 */
export function rebaseBuzz(cur: Board, base: Board, next: Board, id: string): Board | null {
  if (next.open?.buzz !== id || !base.open || base.open.buzz || cur.open?.i !== base.open.i) return null;
  const b = buzz(cur, id);
  return b === cur ? null : b;
}

/**
 * The quizmaster's verdict on `id`'s answer to clue `i`. Only counts if that's still who is
 * answering that clue, so a double tap or a late message never scores twice.
 */
export function judge(b: Board, i: number, id: string, right: boolean): Board {
  const o = b.open;
  if (!o || o.i !== i || o.buzz !== id || o.answer) return b;
  const value = b.clues[i].value;
  const scores = { ...b.scores, [id]: (b.scores[id] ?? 0) + (right ? value : -value) };
  const last: Verdict = { n: (b.last?.n ?? 0) + 1, id, right, value };
  if (right) return finishClue({ ...b, scores, last, turn: id }, id);
  const out = [...o.out, id];
  // Nobody left to buzz: the answer for everyone.
  const left = b.players.some((p) => !out.includes(p.id));
  return { ...b, scores, last, open: { ...o, buzz: null, out, answer: !left, shown: left ? o.shown : FULL } };
}

/** Nobody knows: show the answer to everyone. */
export function showAnswer(b: Board): Board {
  if (!b.open || b.open.answer) return b;
  return { ...b, open: { ...b.open, shown: FULL, buzz: null, answer: true } };
}

/** After the answer was shown: the clue is done (nobody got it), back to the board. */
export function close(b: Board): Board {
  if (!b.open || !b.open.answer) return b;
  return finishClue(b, '');
}

function finishClue(b: Board, by: string): Board {
  const done = { ...b.done, [String(b.open!.i)]: by };
  return { ...b, done, open: null, over: Object.keys(done).length >= b.clues.length };
}

/** Ended early by the quizmaster. */
export const end = (b: Board): Board => (b.over ? b : { ...b, open: null, over: true });

/** Someone joined the room: they play from now on, with 0. Leaving keeps the score on the board. */
export function addPlayers(b: Board, ps: Contestant[]): Board {
  const fresh = ps.filter((p) => !b.players.some((x) => x.id === p.id));
  if (!fresh.length) return b;
  return { ...b, players: [...b.players, ...fresh], scores: { ...b.scores, ...Object.fromEntries(fresh.map((p) => [p.id, 0])) } };
}

/** Best first; ties share a place. */
export function ranking(b: Board) {
  const order = [...b.players].sort((x, y) => (b.scores[y.id] ?? 0) - (b.scores[x.id] ?? 0));
  return order.map((p) => ({ ...p, score: b.scores[p.id] ?? 0, place: 1 + order.filter((o) => (b.scores[o.id] ?? 0) > (b.scores[p.id] ?? 0)).length }));
}

/** A guest's change is taken only if it's exactly their own buzz, made from the current state. */
export const validGuestBuzz = (cur: Board, next: Board, from: string) => canBuzz(cur, from) && JSON.stringify(next) === JSON.stringify(buzz(cur, from));

/** A stored board, checked (damaged or from an older version: null, start again). */
export function cleanBoard(raw: unknown): Board | null {
  const b = raw as Board | null;
  if (!b || typeof b !== 'object' || !Array.isArray(b.cats) || !Array.isArray(b.clues) || !Array.isArray(b.players)) return null;
  if (b.clues.length !== b.cats.length * VALUES.length || !b.clues.every((c) => typeof c?.q?.en === 'string' && typeof c.a?.en === 'string' && Number.isFinite(c.value) && typeof b.cats[c.cat]?.en === 'string')) return null;
  if (!b.players.every((p) => typeof p?.id === 'string' && typeof p.name === 'string')) return null;
  if (!b.scores || typeof b.scores !== 'object' || !Object.values(b.scores).every(Number.isFinite) || !b.done || typeof b.done !== 'object') return null;
  const o = b.open;
  const open = o && Number.isInteger(o.i) && o.i >= 0 && o.i < b.clues.length ? { i: o.i, shown: Math.min(FULL, Math.max(0, Number(o.shown) || 0)), buzz: typeof o.buzz === 'string' ? o.buzz : null, out: Array.isArray(o.out) ? o.out : [], answer: !!o.answer } : null;
  return { ...b, open, last: b.last ?? null, turn: b.turn ?? null, over: !!b.over };
}

/** What a player's phone is sent of the clues: nothing it can't see yet. */
const MASKED: Text = { en: '·', de: '·' };
/** The part of a clue read out so far; the rest only as stand-ins of the same length (the card keeps its size). */
const readOut = (s: string, shown: number) => {
  const n = shown >= FULL ? s.length : Math.floor((s.length * shown) / FULL);
  return s.slice(0, n) + s.slice(n).replace(/\S/g, 'n');
};

/**
 * Rooms: the board as a player's phone gets it. Clues not open are masked; the open clue only as far
 * as it has been read out, its answer only once it is shown. The quizmaster's phone keeps it all.
 */
export function boardForPlayer(b: Board): Board {
  const o = b.open;
  return {
    ...b,
    clues: b.clues.map((c, i) =>
      o?.i === i
        ? { ...c, q: { en: readOut(c.q.en, o.shown), de: readOut(c.q.de, o.shown) }, a: o.answer ? c.a : MASKED }
        : { ...c, q: MASKED, a: MASKED },
    ),
  };
}
