import { SUITS, type Card, type Suit } from '../lib/cards';
import { load, save } from '../lib/storage';
import { hashString, seeded, today } from '../games/number-flip/logic';

/*
 * Shared by the solitaires' Premium modes (Beat the Deck, Accordion): daily and weekly challenges
 * (the same cards for everyone that day or week), card sequences for challenges of your own, and
 * personal records.
 */

/** Today, as the daily challenge knows it (the phone's own date). */
export const dayKey = (d = new Date()) => today(d);

/** This week (from Monday), as the weekly challenge knows it: the Monday's date. */
export function weekKey(d = new Date()) {
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return `w${today(monday)}`;
}

/** The same order for the same seed (everyone gets the same cards), another seed another order. */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const rand = seeded(hashString(seed));
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const RANKS: Record<string, number> = { A: 14, J: 11, Q: 12, K: 13 };
const SUIT_CODE: Record<string, Suit> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
const label = (v: number) => (v === 14 ? 'A' : v === 11 ? 'J' : v === 12 ? 'Q' : v === 13 ? 'K' : String(v));

/** A card as a short code: AS, 10H, QD. */
export const cardCode = (c: Card) => `${label(c.value)}${c.suit[0].toUpperCase()}`;

/** Cards from codes (space or comma between them): null if one isn't a card or a card comes twice. */
export function parseCards(text: string): Card[] | null {
  const codes = text.toUpperCase().split(/[\s,]+/).filter(Boolean);
  const cards: Card[] = [];
  for (const code of codes) {
    const m = /^(10|[2-9]|[AJQK])([SHDC])$/.exec(code);
    if (!m) return null;
    const value = RANKS[m[1]] ?? Number(m[1]);
    const suit = SUIT_CODE[m[2]];
    if (cards.some((c) => c.value === value && c.suit === suit) || !SUITS.includes(suit)) return null;
    cards.push({ value, suit });
  }
  return cards;
}

/* ---------- Personal records ---------- */

interface Log {
  plays: number;
  wins: number;
  best: number | null;
  streak: number;
  bestStreak: number;
}
const EMPTY: Log = { plays: 0, wins: 0, best: null, streak: 0, bestStreak: 0 };
const key = (game: string) => `${game}:records`;

function read(game: string): Log {
  const r = load<Partial<Log> | null>(key(game), null);
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  return r && typeof r === 'object' ? { plays: n(r.plays), wins: n(r.wins), best: typeof r.best === 'number' ? r.best : null, streak: n(r.streak), bestStreak: n(r.bestStreak) } : EMPTY;
}

/** A game played: kept for the records (`best`: 'low' when fewer is better, as cards or piles left). */
export function recordPlay(game: string, result: { won: boolean; score: number }, best: 'low' | 'high' = 'low') {
  const r = read(game);
  const better = r.best == null || (best === 'low' ? result.score < r.best : result.score > r.best);
  const streak = result.won ? r.streak + 1 : 0;
  save(key(game), { plays: r.plays + 1, wins: r.wins + (result.won ? 1 : 0), best: better ? result.score : r.best, streak, bestStreak: Math.max(r.bestStreak, streak) });
}

/** The records: plays, wins, win rate (%), best result, the current and the best winning streak. */
export function statsOf(game: string) {
  const r = read(game);
  return { plays: r.plays, wins: r.wins, rate: r.plays ? Math.round((r.wins / r.plays) * 100) : 0, best: r.best, streak: r.streak, bestStreak: r.bestStreak };
}
