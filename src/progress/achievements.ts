import { tx } from '../i18n';
import type { GlyphName } from '../lib/glyphs';
import type { Played } from '../lib/stats';
import { nightOf } from '../hub/longStats';

/*
 * Achievements (spec §8, free for everyone): worked out from what this phone already records
 * (lib/stats.ts), so nothing new is stored and nothing is about drinking. Each unlocked one is a
 * badge in My Profile and a title the player can wear. The list is content: edit it here.
 */

export interface Progress {
  /** Games finished, by game id (since the app was installed). */
  played: Record<string, number>;
  /** Finished games with crew size and time (since the history started). */
  history: Played[];
  /** How many games the app has. */
  games: number;
}

interface Def {
  id: string;
  name: string;
  desc: string;
  /** Worn in My Profile once unlocked. */
  title: string;
  glyph: GlyphName;
  /** Where the player is now, and where it unlocks. */
  goal: (p: Progress) => { now: number; target: number };
}

const finished = (p: Progress) => Object.values(p.played).reduce((a, b) => a + b, 0);
const tried = (p: Progress) => Object.values(p.played).filter((n) => n > 0).length;
const biggestCrew = (p: Progress) => p.history.reduce((m, h) => Math.max(m, h.n), 0);
const nights = (p: Progress) => new Set(p.history.map((h) => nightOf(h.at))).size;

export const ACHIEVEMENTS = [
  { id: 'first-game', name: tx('First round'), desc: tx('Finish your first game.'), title: tx('Rookie'), glyph: 'flag', goal: (p) => ({ now: finished(p), target: 1 }) },
  { id: 'games-10', name: tx('Getting started'), desc: tx('Finish 10 games.'), title: tx('Regular'), glyph: 'check', goal: (p) => ({ now: finished(p), target: 10 }) },
  { id: 'games-50', name: tx('Seasoned'), desc: tx('Finish 50 games.'), title: tx('Veteran'), glyph: 'medal', goal: (p) => ({ now: finished(p), target: 50 }) },
  { id: 'games-100', name: tx('Hundred club'), desc: tx('Finish 100 games.'), title: tx('Legend'), glyph: 'trophy', goal: (p) => ({ now: finished(p), target: 100 }) },
  { id: 'tried-5', name: tx('Explorer'), desc: tx('Finish 5 different games.'), title: tx('Explorer'), glyph: 'map', goal: (p) => ({ now: tried(p), target: 5 }) },
  { id: 'tried-15', name: tx('Globetrotter'), desc: tx('Finish 15 different games.'), title: tx('Globetrotter'), glyph: 'rocket', goal: (p) => ({ now: tried(p), target: 15 }) },
  { id: 'tried-all', name: tx('Completionist'), desc: tx('Finish every game in prost! at least once.'), title: tx('Completionist'), glyph: 'crown', goal: (p) => ({ now: tried(p), target: p.games }) },
  { id: 'big-crew', name: tx('Full house'), desc: tx('Finish a game with 8 or more players.'), title: tx('Host'), glyph: 'people', goal: (p) => ({ now: biggestCrew(p), target: 8 }) },
  { id: 'nights-10', name: tx('Game night regular'), desc: tx('Play on 10 different nights.'), title: tx('Party starter'), glyph: 'calendar', goal: (p) => ({ now: nights(p), target: 10 }) },
] as const satisfies readonly Def[];

export type AchievementId = (typeof ACHIEVEMENTS)[number]['id'];

export interface AchievementState {
  id: AchievementId;
  name: string;
  desc: string;
  title: string;
  glyph: GlyphName;
  now: number;
  target: number;
  done: boolean;
}

/** Every achievement with the player's progress (capped at the target). */
export function achievements(p: Progress): AchievementState[] {
  return ACHIEVEMENTS.map((a) => {
    const { now, target } = a.goal(p);
    return { id: a.id, name: a.name, desc: a.desc, title: a.title, glyph: a.glyph, now: Math.min(now, target), target, done: target > 0 && now >= target };
  });
}

/** The title worn: only one the player has unlocked, else none. */
export const wornTitle = (picked: unknown, list: AchievementState[]) => list.find((a) => a.done && a.id === picked) ?? null;
