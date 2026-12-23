import { shuffle } from '../../lib/random';
import { QUESTIONS, type Level, type Question, type Topic } from './questions';

/*
 * Pub Quiz: one phone is the quizmaster's (question, answer, scores), every other phone a buzzer.
 * The quizmaster reads the question out; the first to buzz answers. Right: a point, next
 * question. Wrong: the buzzers open again, but nobody buzzes a second time on a question before
 * everyone else has buzzed once (a third time before everyone has buzzed twice, and so on).
 * Players can play alone or as teams, a buzzer per team.
 */

export interface Side {
  id: string;
  name: string;
  color: string;
  /** The phones (player ids) that buzz for this side: one for a player, the members of a team. */
  members: string[];
}

/** How a quiz is played (Premium may change it, premium.ts). */
export interface QuizRules {
  /** Sudden death (a wrong answer puts the side out), speed (a clock per question), wager (the buzz says a stake of 1–3), survival (3 lives). */
  mode: 'classic' | 'sudden' | 'speed' | 'wager' | 'survival';
  /** Speed: seconds per question. */
  seconds: number;
  /** Points for a right answer, and taken off for a wrong one. */
  points: number;
  penalty: number;
}
export const CLASSIC_QUIZ: QuizRules = { mode: 'classic', seconds: 30, points: 1, penalty: 0 };
export const SURVIVAL_LIVES = 3;

export interface Quiz {
  sides: Side[];
  /** Question numbers (in QUESTIONS), in the order they come. */
  deck: number[];
  at: number;
  phase: 'ask' | 'buzzed' | 'over';
  /** Who buzzed (a side's id). */
  by: string | null;
  /** Buzzes on the question asked now, by side. */
  buzzes: Record<string, number>;
  scores: Record<string, number>;
  /** The last answer judged: shown to everyone a moment. */
  verdict: { side: string; right: boolean; n: number } | null;
  seq: number;
  /** The rules played (absent: the classic ones). */
  rules?: QuizRules;
  /** Sudden death and survival: the sides that are out. */
  out?: string[];
  /** Survival: lives left, by side. */
  lives?: Record<string, number>;
  /** Wager: what the side that buzzed staked. */
  stake?: number;
  /** Questions of the group's own: deck numbers from QUESTIONS.length on point here. */
  extra?: Question[];
}

/** The question at a place in the deck (one of the group's own, or from QUESTIONS). */
export const questionAt = (q: Pick<Quiz, 'deck' | 'extra'>, at: number) => {
  const i = q.deck[at];
  return i < QUESTIONS.length ? QUESTIONS[i] : q.extra![i - QUESTIONS.length];
};

export function newQuiz(sides: Side[], levels: Level[], count: number, pool = QUESTIONS, keep: (q: Question) => boolean = () => true, rules?: QuizRules, extra?: Question[]): Quiz {
  // Questions of your own are never left out for their level.
  const fit = pool.map((q, i) => ((q.own || levels.includes(q.level)) && keep(q) ? i : -1)).filter((i) => i >= 0);
  const dealt = shuffle(fit).slice(0, count > 0 ? count : undefined);
  // Only the questions of your own that were dealt travel with the quiz (renumbered after QUESTIONS).
  const used = (extra ?? []).filter((x) => dealt.some((i) => pool[i] === x));
  const deck = dealt.map((i) => (i < QUESTIONS.length ? i : QUESTIONS.length + used.indexOf(pool[i])));
  return {
    ...(rules ? { rules } : {}),
    ...(used.length ? { extra: used } : {}),
    ...(rules?.mode === 'survival' ? { lives: Object.fromEntries(sides.map((s) => [s.id, SURVIVAL_LIVES])) } : {}),
    sides,
    deck,
    at: 0,
    phase: deck.length ? 'ask' : 'over',
    by: null,
    buzzes: Object.fromEntries(sides.map((s) => [s.id, 0])),
    scores: Object.fromEntries(sides.map((s) => [s.id, 0])),
    verdict: null,
    seq: 0,
  };
}

/** May this side buzz now? Only with as few buzzes on this question as anyone else. */
export function canBuzz(q: Quiz, side: string) {
  if (q.phase !== 'ask' || !(side in q.buzzes) || q.out?.includes(side)) return false;
  // Sides that are out don't count: the others never wait for them.
  const least = Math.min(...Object.entries(q.buzzes).flatMap(([id, n]) => (q.out?.includes(id) ? [] : [n])));
  return q.buzzes[side] === least;
}

/** Buzz (wager: with a stake of 1 to 3). */
export function buzz(q: Quiz, side: string, stake = 1): Quiz {
  if (!canBuzz(q, side)) return q;
  const wager = q.rules?.mode === 'wager' ? { stake: Math.min(3, Math.max(1, Math.round(stake) || 1)) } : {};
  return { ...q, ...wager, phase: 'buzzed', by: side, buzzes: { ...q.buzzes, [side]: q.buzzes[side] + 1 }, seq: q.seq + 1 };
}

/** The next question (or the end), every buzzer open again. */
function advance(q: Quiz): Quiz {
  const at = q.at + 1;
  return { ...q, at, phase: at >= q.deck.length ? 'over' : 'ask', by: null, buzzes: Object.fromEntries(q.sides.map((s) => [s.id, 0])) };
}

/** The quizmaster judges the answer of whoever buzzed. */
export function judge(q: Quiz, right: boolean): Quiz {
  if (q.phase !== 'buzzed' || !q.by) return q;
  const r = q.rules;
  const by = q.by;
  const verdict = { side: by, right, n: q.seq + 1 };
  const stake = r?.mode === 'wager' ? (q.stake ?? 1) : null;
  if (right) return { ...advance({ ...q, scores: { ...q.scores, [by]: q.scores[by] + (stake ?? r?.points ?? 1) } }), verdict, seq: q.seq + 1 };
  const scores = { ...q.scores, [by]: q.scores[by] - (stake ?? r?.penalty ?? 0) };
  const lives = q.lives ? { ...q.lives, [by]: Math.max(0, q.lives[by] - 1) } : undefined;
  const goes = r?.mode === 'sudden' || (lives && lives[by] === 0);
  const out = goes ? [...(q.out ?? []), by] : q.out;
  const next: Quiz = { ...q, phase: 'ask', by: null, verdict, seq: q.seq + 1, scores, ...(lives ? { lives } : {}), ...(out ? { out } : {}) };
  // One side left in (alone: none): the quiz is over.
  if (out && q.sides.filter((x) => !out.includes(x.id)).length <= (q.sides.length > 1 ? 1 : 0)) return { ...next, phase: 'over' };
  return next;
}

/** Nobody knows (or the quizmaster moves on): next question, no points. */
export function skip(q: Quiz): Quiz {
  if (q.phase === 'over') return q;
  return { ...advance(q), verdict: null, seq: q.seq + 1 };
}

/**
 * Someone is taken out of the crew mid-quiz (one phone): their side goes, the others keep their
 * points. With everyone else out (sudden death, survival), the last one in has won.
 */
export function dropSides(q: Quiz, crew: string[]): Quiz {
  const sides = q.sides.filter((s) => s.id === 'me' || crew.includes(s.id));
  if (sides.length === q.sides.length || !sides.length) return q;
  const out = q.out?.filter((id) => sides.some((s) => s.id === id));
  const decided = !!out?.length && sides.length - out.length <= 1;
  return { ...q, sides, ...(out ? { out } : {}), ...(decided ? { phase: 'over' as const } : {}) };
}

/** One phone, a crew: whose question is next, after side `id`, among those `still` playing. */
export function sideAfter(sides: Side[], id: string, still: (s: Side) => boolean): string | null {
  const i = sides.findIndex((s) => s.id === id);
  return [...sides.slice(i + 1), ...sides.slice(0, i + 1)].find(still)?.id ?? null;
}

/**
 * Someone joins the crew mid-quiz (one phone): they get a side of their own from the next question on,
 * with no points yet. A quiz started alone ('me') becomes the first crew member's side, points kept.
 */
export function addSides(q: Quiz, crew: Side[]): Quiz {
  const solo = q.sides.length === 1 && q.sides[0].id === 'me' && crew.length > 1;
  const rename = <T>(r: Record<string, T> | undefined) => (r && solo && 'me' in r ? Object.fromEntries(Object.entries(r).map(([k, v]) => [k === 'me' ? crew[0].id : k, v])) : r);
  const id = (x: string | null) => (solo && x === 'me' ? crew[0].id : x);
  const kept = solo ? [crew[0]] : q.sides;
  const added = crew.filter((c) => !kept.some((s) => s.id === c.id));
  if (!solo && !added.length) return q;
  const fresh = <T>(r: Record<string, T> | undefined, v: T) => (r ? { ...r, ...Object.fromEntries(added.map((c) => [c.id, v])) } : r);
  return {
    ...q,
    sides: [...kept, ...added],
    by: id(q.by),
    buzzes: rename(q.buzzes)!,
    scores: fresh(rename(q.scores), 0)!,
    verdict: q.verdict && { ...q.verdict, side: id(q.verdict.side)! },
    ...(q.lives ? { lives: fresh(rename(q.lives), SURVIVAL_LIVES) } : {}),
    ...(q.out ? { out: q.out.map((x) => id(x)!) } : {}),
  };
}

/** The side a phone buzzes for. */
export const sideOf = (q: Quiz, playerId: string) => q.sides.find((s) => s.members.includes(playerId)) ?? null;

/** Best first (sides that are out after the ones still in: the last one in wins). */
export const ranking = (q: Quiz) => [...q.sides].sort((a, b) => Number(!!q.out?.includes(a.id)) - Number(!!q.out?.includes(b.id)) || q.scores[b.id] - q.scores[a.id]);

/** The winners: the best side, and whoever has as many points (of the sides still in, if any side is). */
export function winnersOf(q: Quiz): Side[] {
  const order = ranking(q);
  const isOut = (s: Side) => !!q.out?.includes(s.id);
  return order.filter((s) => q.scores[s.id] === q.scores[order[0].id] && isOut(s) === isOut(order[0]));
}

/** Rooms: a guest's change is taken only if it's exactly their own side's buzz, made from the current state. */
export function validGuestBuzz(cur: Quiz, next: Quiz, from: string): boolean {
  const side = sideOf(cur, from);
  return !!side && canBuzz(cur, side.id) && JSON.stringify(next) === JSON.stringify(buzz(cur, side.id, next.stake));
}

/** What a guest's move must leave as it is (the host checks, net/shared.ts): the rules and the questions of your own; none in a classic quiz. */
export const quizRulesInPlay = (s: { quiz: Pick<Quiz, 'rules' | 'extra'> | null }) => (s.quiz && (s.quiz.rules || s.quiz.extra?.length) ? { rules: s.quiz.rules ?? null, extra: s.quiz.extra ?? null } : null);

/** The question types besides a classic question; any other topic is a category of classic ones. */
export const TYPES = ['truefalse', 'estimate', 'first', 'lie', 'odd', 'words', 'plot', 'connect'] as const satisfies readonly Topic[];
export type Kind = 'classic' | (typeof TYPES)[number];
const isType = (t: Topic): t is (typeof TYPES)[number] => (TYPES as readonly Topic[]).includes(t);

/** Whether a question is one of the picked kinds: a classic one only in a picked category. */
export const picked = (cats: Topic[], kinds: Kind[]) => (q: Question) => (isType(q.topic) ? kinds.includes(q.topic) : kinds.includes('classic') && cats.includes(q.topic));

/**
 * Rooms: the quiz as a buzzer phone gets it. Buzzers never show a question or an answer (the
 * quizmaster reads them out), so the deck comes as stand-ins of the same length and the group's
 * own questions as nothing. Only the quizmaster's phone knows what is asked.
 */
export function quizForBuzzer(q: Quiz): Quiz {
  return { ...q, deck: q.deck.map(() => -1), ...(q.extra ? { extra: q.extra.map(() => null) as unknown as Question[] } : {}) };
}
