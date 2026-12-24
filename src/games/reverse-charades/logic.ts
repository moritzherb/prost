// Pantomime (id reverse-charades): one player guesses while the rest of their team acts the word out. Approved rules
// (docs/PHASE3_PLAN.md, Q7): six to ten players in two teams; the words are typed in by the players,
// each entry hidden; the guesser rotates inside each team; a turn is 30 seconds and the team gets
// as many words as it can; the guesser never sees the word; no skipping (and, at the table, no
// pointing or spelling); the first team to 11 points wins.
import { shuffle } from '../../lib/random';

export const MIN_PLAYERS = 6;
export const MAX_PLAYERS = 10;
export const TARGET = 11;
export const TURN_S = 30;
export const MAX_WORD = 40;

export type Team = 0 | 1;

export interface Game {
  /** Player indexes (into the crew) of each team. */
  teams: [number[], number[]];
  scores: [number, number];
  /** The team whose turn it is. */
  team: Team;
  /** For each team, the place in the team of its next guesser. */
  guesser: [number, number];
  /** Words still to be guessed, in the order they come up. */
  pool: string[];
  winner: Team | null;
}

/** Two teams of the crew, alternating (a, b, a, b, ...), as a starting point the group can change. */
export function splitTeams(count: number): [number[], number[]] {
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < count; i++) (i % 2 ? b : a).push(i);
  return [a, b];
}

/** Each team needs a guesser and at least one player to act. */
export const teamsReady = (teams: [number[], number[]]) => teams[0].length >= 2 && teams[1].length >= 2;

const key = (w: string) => w.trim().toLocaleLowerCase();

/** The words typed in, tidied: no empty ones and no word twice. */
export function cleanWords(words: string[]): string[] {
  const seen = new Set<string>();
  return words
    .map((w) => w.trim().replace(/\s+/g, ' ').slice(0, MAX_WORD))
    .filter((w) => w && !seen.has(key(w)) && seen.add(key(w)));
}

export function newGame(teams: [number[], number[]], words: string[], first: Team = 0): Game {
  return { teams, scores: [0, 0], team: first, guesser: [0, 0], pool: shuffle(cleanWords(words)), winner: null };
}

/** Add more words to the pool (when it ran dry), without doubles of words still in it. */
export function addWords(g: Game, words: string[]): Game {
  const have = new Set(g.pool.map(key));
  return { ...g, pool: [...g.pool, ...shuffle(cleanWords(words).filter((w) => !have.has(key(w))))] };
}

/** Who guesses this turn (a crew index). */
export const guesserOf = (g: Game) => g.teams[g.team][g.guesser[g.team] % g.teams[g.team].length];

/** The word the actors see now. */
export const currentWord = (g: Game) => g.pool[0] ?? null;

/** The guesser got it: a point, and the next word. The first team to 11 wins at once. */
export function got(g: Game): Game {
  if (g.winner != null || !g.pool.length) return g;
  const scores: [number, number] = [...g.scores];
  scores[g.team] += 1;
  return { ...g, scores, pool: g.pool.slice(1), winner: scores[g.team] >= TARGET ? g.team : null };
}

/** Time is up: the word on screen goes back into the pool, the other team plays, and this team's next player will guess. */
export function endTurn(g: Game): Game {
  if (g.winner != null) return g;
  const guesser: [number, number] = [...g.guesser];
  guesser[g.team] += 1;
  const pool = g.pool.length > 1 ? [...g.pool.slice(1), g.pool[0]] : g.pool;
  return { ...g, guesser, pool, team: g.team === 0 ? 1 : 0 };
}

/** The group stops early (out of words): the team ahead wins, equal is a draw. */
export const leader = (g: Game): Team | 'draw' => (g.scores[0] === g.scores[1] ? 'draw' : g.scores[0] > g.scores[1] ? 0 : 1);
