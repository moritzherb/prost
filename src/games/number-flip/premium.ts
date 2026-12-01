import { allowedMode, hashString, ranking, type BoardSize, type Level, type Mode, type ModeFeatureId } from './logic';

/*
 * Number Flip's Premium settings, as plain data and rules (the screens are in NumberFlip.tsx):
 * boxes of 6–12 flaps, any number of tournament rounds and how a tournament is scored, the time
 * limit of Time attack, 2 v 2 teams, and challenges (a fixed row of dice, played like the daily
 * one). Free: Classic, boxes 1–9 and 1–12, Normal and Hard.
 */

export interface NfSetup {
  mode: Mode;
  size: BoardSize;
  level: Level;
  rounds: number;
  /** The 4 players mode: a square box, each player's row of flaps on a side of their own. */
  square?: boolean;
  /** Time attack: seconds for a whole box (free: 45). */
  timeLimit?: number;
  /** 2 v 2: the 1st and 3rd player against the 2nd and 4th. */
  teams?: boolean;
  /** Tournament: lowest total of all rounds, or most rounds won. */
  scoring?: Scoring;
  /** The saved challenge to play (its preset id). */
  challenge?: string;
}

export type Scoring = 'total' | 'wins';

export const FREE_SIZES: BoardSize[] = [9, 12];
export const SIZES = { min: 6, max: 12 };
export const FREE_ROUNDS = [5, 10];
export const ROUNDS = { min: 2, max: 20 };
export const FREE_TIME = 45;
export const TIME = { min: 15, max: 120 };

type Feature = 'number-flip.advanced' | 'number-flip.teams' | ModeFeatureId;

const inRange = (n: unknown, r: { min: number; max: number }) => typeof n === 'number' && Number.isInteger(n) && n >= r.min && n <= r.max;
const clamp = (n: number, r: { min: number; max: number }) => Math.min(r.max, Math.max(r.min, Math.round(n)));

/** The setup a user may play: anything Premium they don't have falls back to the free choice. */
export function allowedSetup(s: NfSetup, unlocked: (id: Feature) => boolean): NfSetup {
  const mode = allowedMode(s.mode, unlocked);
  const out: NfSetup = { ...s, mode };
  // Box size: 9 and 12 for all; 6–12 with Premium; anything else is the usual 9.
  if (!FREE_SIZES.includes(s.size)) out.size = inRange(s.size, SIZES) && unlocked('number-flip.advanced') ? s.size : 9;
  if (!FREE_ROUNDS.includes(s.rounds)) out.rounds = typeof s.rounds === 'number' && unlocked('number-flip.advanced') ? clamp(s.rounds, ROUNDS) : 5;
  if (s.timeLimit != null && s.timeLimit !== FREE_TIME) out.timeLimit = typeof s.timeLimit === 'number' && unlocked('number-flip.advanced') ? clamp(s.timeLimit, TIME) : FREE_TIME;
  if (s.scoring && s.scoring !== 'total') out.scoring = s.scoring === 'wins' && unlocked('number-flip.advanced') ? 'wins' : 'total';
  if (s.teams) out.teams = unlocked('number-flip.teams');
  if (mode !== 'challenge') out.challenge = mode === s.mode ? s.challenge : undefined;
  return out;
}

/** 2 v 2 is played only with 4 players on the long box, in modes made of rounds of boxes (not survival, not a challenge). */
export const teamsActive = (s: NfSetup, players: number) => !!s.teams && players === 4 && !s.square && s.mode !== 'survival' && s.mode !== 'challenge';

/** 2 v 2 teams from the order of play: 1st and 3rd, 2nd and 4th. Only for exactly 4. */
export const teamsOf = (order: string[]): [string[], string[]] | null => (order.length === 4 ? [[order[0], order[2]], [order[1], order[3]]] : null);

export const teamTotals = (scores: Record<string, number>, teams: [string[], string[]]) => teams.map((team) => team.reduce((sum, id) => sum + (scores[id] ?? 0), 0)) as [number, number];

/** Teams as players of their own ('team-1', 'team-2'), each round's scores added up. */
const asTeams = (rounds: Record<string, number>[], teams: [string[], string[]]) => rounds.map((r) => Object.fromEntries(teamTotals(r, teams).map((v, i) => [`team-${i + 1}`, v])));

/**
 * A tournament's order, best first: by lowest total, or by most rounds won (a round's lowest score
 * wins it; a draw, all of them) with the lower total first among equals.
 */
export function standings(rounds: Record<string, number>[], scoring: Scoring, teams?: [string[], string[]] | null) {
  const list = teams ? asTeams(rounds, teams) : rounds;
  const ids = [...new Set(list.flatMap((r) => Object.keys(r)))];
  const total = (id: string) => list.reduce((sum, r) => sum + (r[id] ?? 0), 0);
  const wins = (id: string) => list.filter((r) => id in r && ranking(r).best.includes(id)).length;
  const rows = ids.map((id) => ({ id, total: total(id), wins: wins(id), value: scoring === 'wins' ? wins(id) : total(id) }));
  return rows.sort((a, b) => (scoring === 'wins' ? b.wins - a.wins : 0) || a.total - b.total);
}

/* ---------- Challenges ---------- */

export interface Challenge {
  size: BoardSize;
  level: Level;
  /** The dice, in order; played again from the start when they run out. */
  rolls: [number, number][];
}

export const MAX_ROLLS = 60;

/** Where the best on a challenge is kept: changing the challenge (its dice, box or level) starts a new best. */
export const challengeKey = (id: string, c: Challenge) => `number-flip-challenge-${id}-${hashString(JSON.stringify([c.size, c.level, c.rolls]))}`;

const die = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 6;

/** A challenge as it may be played, or null (a shared one from someone else is checked here too). */
export function cleanChallenge(raw: unknown): Challenge | null {
  const c = raw as Partial<Challenge> | null;
  if (!c || typeof c !== 'object' || !inRange(c.size, SIZES) || (c.level !== 'normal' && c.level !== 'hard')) return null;
  if (!Array.isArray(c.rolls) || c.rolls.length < 1 || c.rolls.length > MAX_ROLLS) return null;
  if (!c.rolls.every((r) => Array.isArray(r) && r.length === 2 && die(r[0]) && die(r[1]))) return null;
  return { size: c.size as number, level: c.level, rolls: c.rolls.map(([a, b]) => [a, b] as [number, number]) };
}
