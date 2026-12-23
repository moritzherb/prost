// 20 Words or Less, for two on one phone. Approved rules (docs/PHASE3_PLAN.md, Q4): the hinter types
// seven secret answers of their own; the answers are played in that order; each hint is one word,
// never repeated in the round and never the answer; the partner guesses out loud and the hinter
// marks it right or wrong. All seven within 20 hints is a success, needing a 21st hint loses the
// round. A match is two rounds with the roles swapped: fewer hints wins, equal is a draw.

export const ANSWERS = 7;
export const MAX_HINTS = 20;
export const MAX_ANSWER = 40;
export const MAX_HINT = 30;

export type Seat = 0 | 1;

export interface Round {
  /** Who gives the hints (the other one guesses). */
  hinter: Seat;
  answers: string[];
  /** The answer being guessed (0 to 6; 7 when all are done). */
  at: number;
  /** Every hint given this round, in order. */
  hints: string[];
  /** 'hint': waiting for a hint; 'guess': the partner guesses; 'done': the round is over. */
  phase: 'hint' | 'guess' | 'done';
  /** It took more than 20 hints: the round is lost. */
  bust: boolean;
}

/** The answers with spaces tidied; empty ones count as missing. */
export const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');
const norm = (s: string) => tidy(s).toLocaleLowerCase().replace(/[\s.,!?;:"'’-]/g, '');

export function newRound(hinter: Seat, answers: string[]): Round {
  return { hinter, answers: answers.map(tidy), at: 0, hints: [], phase: 'hint', bust: false };
}

/** Are the seven answers ready? */
export const answersReady = (answers: string[]) => answers.length === ANSWERS && answers.every((a) => tidy(a).length > 0);

export type HintProblem = 'empty' | 'words' | 'repeat' | 'answer';

/** Why a hint can't be given, or null when it can. */
export function hintProblem(r: Round, hint: string): HintProblem | null {
  const h = tidy(hint);
  if (!h) return 'empty';
  if (/\s/.test(h)) return 'words';
  if (r.hints.some((x) => norm(x) === norm(h))) return 'repeat';
  if (norm(r.answers[r.at] ?? '') === norm(h)) return 'answer';
  return null;
}

export function giveHint(r: Round, hint: string): Round {
  if (r.phase !== 'hint' || hintProblem(r, hint)) return r;
  return { ...r, hints: [...r.hints, tidy(hint)], phase: 'guess' };
}

/** The hinter marks the guess. Right: on to the next answer. Wrong: the same one. Lost if that needs a hint and all 20 are used. */
export function judge(r: Round, right: boolean): Round {
  if (r.phase !== 'guess') return r;
  const at = right ? r.at + 1 : r.at;
  if (at >= ANSWERS) return { ...r, at, phase: 'done' };
  if (r.hints.length >= MAX_HINTS) return { ...r, at, phase: 'done', bust: true };
  return { ...r, at, phase: 'hint' };
}

/** Hints left before the round is lost. */
export const hintsLeft = (r: Round) => MAX_HINTS - r.hints.length;

/**
 * Who won the match, by the rounds they gave the hints in: a lost round loses to a finished one,
 * otherwise fewer hints wins. Two lost rounds, or the same number of hints, is a draw.
 */
export function matchWinner(a: Round, b: Round): Seat | 'draw' {
  if (a.bust !== b.bust) return a.bust ? b.hinter : a.hinter;
  if (a.bust || a.hints.length === b.hints.length) return 'draw';
  return a.hints.length < b.hints.length ? a.hinter : b.hinter;
}
