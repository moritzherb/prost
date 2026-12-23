import { describe, expect, it } from 'vitest';
import { addSides, buzz, canBuzz, CLASSIC_QUIZ, dropSides, judge, newQuiz, picked, skip, SURVIVAL_LIVES, TYPES, validGuestBuzz, winnersOf, type Side } from './logic';
import { QUESTIONS } from './questions';

const sides: Side[] = ['a', 'b', 'c'].map((id) => ({ id, name: id, color: '#fff', members: [id] }));

describe('Pub Quiz', () => {
  it('every question has both languages, an answer, and a level 1–4', () => {
    for (const q of QUESTIONS) {
      expect(q.q.de && q.q.en && q.a.de && q.a.en).toBeTruthy();
      expect([1, 2, 3, 4]).toContain(q.level);
    }
    expect(QUESTIONS.length).toBeGreaterThan(200);
  });

  it('only the levels picked, as many as asked', () => {
    const q = newQuiz(sides, [1], 10);
    expect(q.deck).toHaveLength(10);
    expect(q.deck.every((i) => QUESTIONS[i].level === 1)).toBe(true);
    expect(new Set(q.deck).size).toBe(10);
  });

  it('only the categories and types picked; categories only for classic questions', () => {
    const keep = picked(['film'], ['classic', 'lie']);
    const q = newQuiz(sides, [1, 2, 3, 4], 1000, QUESTIONS, keep);
    expect(q.deck.length).toBeGreaterThan(10);
    expect(q.deck.every((i) => ['film', 'lie'].includes(QUESTIONS[i].topic))).toBe(true);
    const types = newQuiz(sides, [1, 2, 3, 4], 1000, QUESTIONS, picked(['film'], ['plot']));
    expect(types.deck.every((i) => QUESTIONS[i].topic === 'plot')).toBe(true);
    expect((TYPES as readonly string[]).includes('film')).toBe(false);
  });

  it('first buzz answers; right scores and moves on', () => {
    let q = newQuiz(sides, [1, 2], 5);
    q = buzz(q, 'b');
    expect(q.phase).toBe('buzzed');
    expect(buzz(q, 'a')).toBe(q); // locked while b answers
    q = judge(q, true);
    expect(q.scores.b).toBe(1);
    expect(q.at).toBe(1);
    expect(q.phase).toBe('ask');
  });

  it('wrong opens again, but nobody buzzes twice before everyone has once', () => {
    let q = newQuiz(sides, [1, 2], 5);
    q = judge(buzz(q, 'a'), false);
    expect(canBuzz(q, 'a')).toBe(false);
    q = judge(buzz(q, 'b'), false);
    expect(canBuzz(q, 'a')).toBe(false);
    q = judge(buzz(q, 'c'), false);
    // Everyone has buzzed once: a may buzz again.
    expect(canBuzz(q, 'a')).toBe(true);
    expect(q.at).toBe(0);
  });

  it('skip moves on; the last question ends it', () => {
    let q = newQuiz(sides, [1], 2);
    q = skip(skip(q));
    expect(q.phase).toBe('over');
  });
});

describe('addSides (crew joins mid-quiz)', () => {
  const side = (id: string) => ({ id, name: id, color: '#fff', members: [id] });
  it('adds a new side with no points and keeps the others', () => {
    const q = { ...newQuiz([side('a'), side('b')], [1, 2, 3, 4], 3), scores: { a: 2, b: 1 } };
    const next = addSides(q, [side('a'), side('b'), side('c')]);
    expect(next.sides.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(next.scores).toEqual({ a: 2, b: 1, c: 0 });
    expect(addSides(next, [side('a'), side('b'), side('c')])).toBe(next);
  });
  it('turns a quiz started alone into the first crew member’s side, points kept', () => {
    const q = { ...newQuiz([{ id: 'me', name: 'You', color: '#fff', members: ['me'] }], [1, 2, 3, 4], 3, undefined, undefined, { ...CLASSIC_QUIZ, mode: 'survival' }), scores: { me: 4 } };
    const next = addSides(q, [side('a'), side('b')]);
    expect(next.sides.map((s) => s.id)).toEqual(['a', 'b']);
    expect(next.scores).toEqual({ a: 4, b: 0 });
    expect(next.lives).toEqual({ a: SURVIVAL_LIVES, b: SURVIVAL_LIVES });
  });
});

describe('dropSides (someone is taken out of the crew mid-quiz)', () => {
  const start = (mode: 'classic' | 'sudden') => newQuiz(sides, [1, 2, 3, 4], 5, undefined, undefined, { ...CLASSIC_QUIZ, mode });
  it('takes their side out; the others keep their points', () => {
    const q = { ...start('classic'), scores: { a: 2, b: 1, c: 3 } };
    const next = dropSides(q, ['a', 'c']);
    expect(next.sides.map((s) => s.id)).toEqual(['a', 'c']);
    expect([next.scores.a, next.scores.c, next.phase]).toEqual([2, 3, 'ask']);
    expect(dropSides(next, ['a', 'c'])).toBe(next);
  });
  it('sudden death: with everyone else out, the last one in has won', () => {
    const q = dropSides(judge(buzz(start('sudden'), 'a'), false), ['a', 'b']);
    expect(q.phase).toBe('over');
    expect(winnersOf(q).map((s) => s.id)).toEqual(['b']);
  });
});

describe('who wins', () => {
  it('sudden death: only the last one in, also with nobody on a point', () => {
    let q = newQuiz(sides, [1, 2, 3, 4], 5, undefined, undefined, { ...CLASSIC_QUIZ, mode: 'sudden' });
    q = judge(buzz(q, 'a'), false);
    q = judge(buzz(q, 'b'), false);
    expect(q.phase).toBe('over');
    expect(winnersOf(q).map((s) => s.id)).toEqual(['c']);
  });
  it('the most points; a tie is shared', () => {
    const q = { ...newQuiz(sides, [1], 1), scores: { a: 2, b: 1, c: 2 } };
    expect(winnersOf(q).map((s) => s.id)).toEqual(['a', 'c']);
  });
});

describe('what a guest’s phone may change', () => {
  const q = newQuiz([sides[0], { ...sides[1], members: ['b', 'd'] }], [1], 5);
  it('its own side’s buzz, once', () => {
    expect(validGuestBuzz(q, buzz(q, 'a'), 'a')).toBe(true);
    expect(validGuestBuzz(q, buzz(q, 'b'), 'd')).toBe(true);
    expect(validGuestBuzz(buzz(q, 'a'), buzz(q, 'a'), 'a')).toBe(false);
  });
  it('a wager’s stake from 1 to 3', () => {
    const w = newQuiz(sides, [1], 5, undefined, undefined, { ...CLASSIC_QUIZ, mode: 'wager' });
    expect(validGuestBuzz(w, buzz(w, 'a', 3), 'a')).toBe(true);
    expect(validGuestBuzz(w, { ...buzz(w, 'a'), stake: 50 }, 'a')).toBe(false);
  });
  it('nothing else: no points, no verdict, no buzz for others, no other question', () => {
    const mine = buzz(q, 'a');
    expect(validGuestBuzz(q, { ...mine, scores: { a: 9, b: 0 } }, 'a')).toBe(false);
    expect(validGuestBuzz(q, buzz(q, 'b'), 'a')).toBe(false);
    expect(validGuestBuzz(q, buzz(q, 'a'), 'stranger')).toBe(false);
    expect(validGuestBuzz(mine, judge(mine, true), 'a')).toBe(false);
    expect(validGuestBuzz(q, skip(q), 'a')).toBe(false);
  });
});
