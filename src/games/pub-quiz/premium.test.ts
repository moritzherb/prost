import { describe, expect, it } from 'vitest';
import { buzz, canBuzz, judge, newQuiz, questionAt, ranking, type Side } from './logic';
import { QUESTIONS, type Question } from './questions';
import { allowedQuiz, CLASSIC_QUIZ, cleanQuiz, FREE, freeKeep, type QuizRules } from './premium';

const sides: Side[] = ['a', 'b', 'c'].map((id) => ({ id, name: id, color: '#000', members: [id] }));
const quiz = (rules?: QuizRules) => newQuiz(sides, [1, 2], 5, QUESTIONS, () => true, rules);

describe('Pub Quiz Premium', () => {
  it('free: the decided categories, classic questions, the basic levels', () => {
    expect(FREE.topics).toEqual(['general', 'geography', 'history', 'sports', 'film', 'entertainment']);
    expect(FREE.kinds).toEqual(['classic']);
    expect(FREE.levels).toEqual([1, 2]);
    const keep = freeKeep();
    expect(QUESTIONS.filter(keep).every((q) => FREE.topics.includes(q.topic) && FREE.levels.includes(q.level))).toBe(true);
    expect(QUESTIONS.filter(keep).length).toBeGreaterThan(100);
  });

  it('sudden death: a wrong answer puts the side out; the last one in wins', () => {
    let q = quiz({ ...CLASSIC_QUIZ, mode: 'sudden' });
    q = judge(buzz(q, 'a'), false);
    expect(q.out).toEqual(['a']);
    expect(canBuzz(q, 'a')).toBe(false);
    q = judge(buzz(q, 'b'), false);
    expect(q.phase).toBe('over');
  });

  it('survival: three lives, a wrong answer costs one', () => {
    let q = quiz({ ...CLASSIC_QUIZ, mode: 'survival' });
    q = judge(buzz(q, 'a'), false);
    expect(q.lives).toEqual({ a: 2, b: 3, c: 3 });
    expect(q.out ?? []).toEqual([]);
  });

  it('wager: the buzz says the stake (1–3), right wins it, wrong loses it', () => {
    let q = quiz({ ...CLASSIC_QUIZ, mode: 'wager' });
    q = judge(buzz(q, 'a', 3), true);
    expect(q.scores.a).toBe(3);
    q = judge(buzz(q, 'b', 2), false);
    expect(q.scores.b).toBe(-2);
    expect(buzz(q, 'c', 9).stake).toBe(3);
  });

  it('scoring of your own: points for a right answer, a penalty for a wrong one', () => {
    let q = quiz({ ...CLASSIC_QUIZ, points: 2, penalty: 1 });
    q = judge(buzz(q, 'a'), true);
    q = judge(buzz(q, 'b'), false);
    expect(q.scores).toMatchObject({ a: 2, b: -1 });
  });

  it('questions of your own travel with the quiz', () => {
    const own = [{ topic: 'general' as const, level: 1 as const, q: { de: 'Mine?', en: 'Mine?' }, a: { de: 'Yes', en: 'Yes' } }];
    const q = newQuiz(sides, [1], 50, [...QUESTIONS, ...own], (x) => x === own[0], undefined, own);
    expect(q.deck).toHaveLength(1);
    expect(questionAt(q, 0)).toEqual(own[0]);
  });

  it('only real values; without Premium the classic quiz', () => {
    expect(cleanQuiz({ mode: 'x', seconds: 999, points: 9, penalty: -3 })).toEqual({ ...CLASSIC_QUIZ, seconds: 60, points: 3, penalty: 0 });
    const r: QuizRules = { mode: 'speed', seconds: 15, points: 2, penalty: 1 };
    expect(allowedQuiz(r, () => false)).toEqual(CLASSIC_QUIZ);
    expect(allowedQuiz(r, (id) => id === 'pub-quiz.settings')).toEqual({ ...CLASSIC_QUIZ, seconds: 15, points: 2, penalty: 1 });
    expect(allowedQuiz(r, () => true)).toEqual(r);
  });

  it('sudden death: the last one in wins, whatever the points', () => {
    let q = quiz({ ...CLASSIC_QUIZ, mode: 'sudden' });
    q = judge(buzz(q, 'a'), true);
    q = judge(buzz(q, 'a'), false);
    q = judge(buzz(q, 'b'), false);
    expect(q.phase).toBe('over');
    expect(ranking(q)[0].id).toBe('c');
  });

  it('only the questions of your own that are dealt travel with the quiz, and their level is never filtered', () => {
    const own: Question[] = [1, 2, 3].map((n) => ({ topic: 'general', level: 4, q: { de: `Q${n}`, en: `Q${n}` }, a: { de: 'A', en: 'A' }, own: true }));
    const q = newQuiz(sides, [1], 2, [...QUESTIONS, ...own], (x) => own.includes(x), undefined, own);
    expect(q.deck).toHaveLength(2);
    expect(q.extra).toHaveLength(2);
    expect([questionAt(q, 0), questionAt(q, 1)].every((x) => own.includes(x))).toBe(true);
  });
});
