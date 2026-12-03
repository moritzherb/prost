import { newDeck, type Card } from '../../lib/cards';
import { load, save } from '../../lib/storage';
import { dayKey, seededShuffle } from '../../premium/solo';

/*
 * The daily challenge, free for everyone (master spec 6.1): today's bus ride. The classic ride
 * (classic road, all five questions, a miss sends you back to question 1) on a deck shuffled by
 * the date, so everyone who drives the bus today gets the same cards. Fewer cards flipped is
 * better; the phone keeps its best of the day.
 *
 * Like Number Flip's daily dice it goes by the phone's own date and needs no server: phones in
 * other time zones change day at their own midnight, and there is no shared leaderboard.
 */

export const dailySeed = (day: string) => `bus-driver:${day}`;

/** Today's deck, and when it runs out the nth fresh one (the same for everyone in that order). */
export const dailyDeck = (day: string, n = 0): Card[] => seededShuffle(newDeck(), n ? `${dailySeed(day)}:${n}` : dailySeed(day));

const KEY = 'bus-driver:daily';

/** The fewest cards this phone needed for that day's ride, or null (not driven yet, or another day). */
export function dailyBest(day = dayKey()): number | null {
  const r = load<{ day?: unknown; best?: unknown } | null>(KEY, null);
  if (!r || typeof r !== 'object' || r.day !== day) return null;
  return typeof r.best === 'number' && Number.isInteger(r.best) && r.best > 0 ? r.best : null;
}

/** A daily ride finished in `cards` cards: kept if it's the day's best. */
export function recordDaily(cards: number, day = dayKey()): { best: number; isBest: boolean } {
  const prev = dailyBest(day);
  const isBest = prev == null || cards < prev;
  const best = isBest ? cards : prev;
  save(KEY, { day, best });
  return { best, isBest };
}
