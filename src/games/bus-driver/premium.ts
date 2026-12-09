import { QUESTIONS, type QuestionId } from './logic';
import type { BoardMode, BoardQuestion } from './board';

/*
 * Bus Driver's Premium ride options (master spec 6.1): the Diamond and Zigzag roads, the ride's
 * length (short, classic = today's ride, long), and custom rides saved as presets. Free: the
 * Classic road at its classic length. A miss never costs more than today's most (5 sips), so a
 * longer ride is longer, not a bigger drink.
 */

export type Road = 'classic' | BoardMode;
export type RideLength = 'short' | 'classic' | 'long';
export type OnWrong = 'start' | 'stay';

export interface CustomRide {
  road: Road;
  length: RideLength;
  /** A miss: back to the first question (as always), or the same question again. Classic road only. */
  onWrong: OnWrong;
  /** The classic road's questions, in order (else the length decides). */
  questions?: QuestionId[];
  /** A board road's question per row, bottom first (else the road's usual ones). */
  rows?: BoardQuestion[];
}

export interface RideSetup {
  road: Road;
  length: RideLength;
  /** A custom ride picked from the presets: it decides the road and length. */
  ride?: CustomRide;
}

/** The most sips a miss costs on the ride (today's classic ride's last question). */
export const MAX_RIDE_SIPS = 5;

const ROADS: Road[] = ['classic', 'diamond', 'zigzag'];
const LENGTHS: RideLength[] = ['short', 'classic', 'long'];

/** The rows of a board road, bottom first, and the question each row asks. */
export function boardLayout(mode: BoardMode, length: RideLength, own?: BoardQuestion[]): { rows: number[]; questions: BoardQuestion[] } {
  const rows =
    mode === 'diamond'
      ? { short: [1, 2, 1], classic: [1, 2, 3, 2, 1], long: [1, 2, 3, 4, 3, 2, 1] }[length]
      : { short: [1, 2, 1], classic: [1, 2, 1, 2, 1], long: [1, 2, 1, 2, 1, 2, 1] }[length];
  // Diamond: red or black at the bottom, then higher or lower. Zigzag: single cards red or black, pairs higher or lower.
  const usual = rows.map((n, i): BoardQuestion => (mode === 'diamond' ? (i === 0 ? 'color' : 'higher-lower') : n === 1 ? 'color' : 'higher-lower'));
  // A custom ride's own questions, when they fit this board (cleanRide checks them).
  return { rows, questions: own && own.length === rows.length ? own : usual };
}

/** The classic road's questions for a length (classic: all five, as today). */
export function classicQuestions(length: RideLength): QuestionId[] {
  const all = QUESTIONS.map((q) => q.id);
  if (length === 'short') return all.slice(0, 3);
  if (length === 'long') return [...all, 'higher-lower', 'inside-outside', 'have-it'];
  return all;
}

/** Cards a question needs in hand before it can be asked (higher or lower: one to compare, …). */
export const NEEDS: Record<QuestionId, number> = { color: 0, 'higher-lower': 1, 'have-it': 1, 'inside-outside': 2, suit: 0 };
const IDS = QUESTIONS.map((q) => q.id);
export const MAX_QUESTIONS = 8;

/** A custom ride as it may be played, or null (a friend's shared ride is checked here too). */
export function cleanRide(raw: unknown): CustomRide | null {
  const r = raw as Partial<CustomRide> | null;
  if (!r || typeof r !== 'object' || !ROADS.includes(r.road as Road) || !LENGTHS.includes(r.length as RideLength)) return null;
  if (r.onWrong !== 'start' && r.onWrong !== 'stay') return null;
  // The rule for a miss is the classic road's; on a board a miss always starts over.
  const out: CustomRide = { road: r.road as Road, length: r.length as RideLength, onWrong: r.road === 'classic' ? r.onWrong : 'start' };
  if (out.road !== 'classic') {
    if (r.rows == null) return out;
    // Each row asks red or black, or higher or lower; the bottom row has no card below to compare.
    const rows = r.rows;
    const n = boardLayout(out.road, out.length).rows.length;
    if (!Array.isArray(rows) || rows.length !== n || rows[0] !== 'color' || !rows.every((q) => q === 'color' || q === 'higher-lower')) return null;
    return { ...out, rows: [...rows] };
  }
  if (r.questions == null) return out;
  const q = r.questions;
  if (!Array.isArray(q) || q.length < 1 || q.length > MAX_QUESTIONS) return null;
  if (!q.every((id, i) => IDS.includes(id) && i >= NEEDS[id as QuestionId])) return null;
  return { ...out, questions: [...q] };
}

type Feature = 'bus-driver.roads' | 'bus-driver.length' | 'bus-driver.custom-ride';

/** The ride a user may drive: Premium choices they don't have fall back to the Classic road, classic length. */
export function allowedRide(s: RideSetup, unlocked: (id: Feature) => boolean): RideSetup {
  if (s.ride) {
    const ride = cleanRide(s.ride);
    if (ride && unlocked('bus-driver.custom-ride')) return { road: ride.road, length: ride.length, ride };
    return { road: 'classic', length: 'classic' };
  }
  return {
    road: s.road === 'classic' || unlocked('bus-driver.roads') ? s.road : 'classic',
    length: s.length === 'classic' || unlocked('bus-driver.length') ? s.length : 'classic',
  };
}
