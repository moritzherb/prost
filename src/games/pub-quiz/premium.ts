import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_QUIZ, type Kind, type QuizRules } from './logic';
import type { Level, Question, Topic } from './questions';

/*
 * Pub Quiz's Premium options (master spec 6.27). Free (owner decision 2026-12-01, kept here in
 * one place so it can change): General Knowledge, Geography, History, Sports, Music & Movies;
 * the basic levels; classic open-answer questions. Premium: every other category, type and level,
 * questions of your own, the packs, advanced settings, modes, presets and designs.
 */

export { CLASSIC_QUIZ, type QuizRules };

/** The free subset. "Music & Movies" is two categories here: Film & TV, and Music & stars. */
export const FREE: { topics: Topic[]; kinds: Kind[]; levels: Level[] } = {
  topics: ['general', 'geography', 'history', 'sports', 'film', 'entertainment'],
  kinds: ['classic'],
  levels: [1, 2],
};

/** Is a question in the free subset? */
export const freeKeep = () => (q: Question) => FREE.topics.includes(q.topic) && FREE.levels.includes(q.level);

const int = (v: unknown, min: number, max: number, d: number) => (typeof v === 'number' && Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : d);

export function cleanQuiz(raw: unknown): QuizRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof QuizRules, unknown>>;
  return {
    mode: r.mode === 'sudden' || r.mode === 'speed' || r.mode === 'wager' || r.mode === 'survival' ? r.mode : 'classic',
    seconds: int(r.seconds, 10, 60, CLASSIC_QUIZ.seconds),
    points: int(r.points, 1, 3, CLASSIC_QUIZ.points),
    penalty: int(r.penalty, 0, 2, CLASSIC_QUIZ.penalty),
  };
}

/** Modes with their feature, settings (time, scoring) with theirs; classic without Premium. */
export function allowedQuiz(raw: unknown, unlocked: (id: FeatureId) => boolean): QuizRules {
  const r = cleanQuiz(raw);
  const set = unlocked('pub-quiz.settings');
  return { mode: r.mode !== 'classic' && unlocked('pub-quiz.modes') ? r.mode : 'classic', seconds: set ? r.seconds : CLASSIC_QUIZ.seconds, points: set ? r.points : CLASSIC_QUIZ.points, penalty: set ? r.penalty : CLASSIC_QUIZ.penalty };
}

export const isClassic = (r: QuizRules) => JSON.stringify(r) === JSON.stringify(CLASSIC_QUIZ);
