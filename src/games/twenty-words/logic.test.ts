import { describe, expect, it } from 'vitest';
import { answersReady, giveHint, hintProblem, hintsLeft, judge, matchWinner, MAX_HINTS, newRound, type Round } from './logic';

const SEVEN = ['Paris', 'Ice cream', 'Dog', 'Moon', 'Guitar', 'Pizza', 'Beach'];

/** Give a hint and mark the guess. */
const step = (r: Round, hint: string, right: boolean) => judge(giveHint(r, hint), right);

describe('20 Words or Less', () => {
  it('needs all seven answers', () => {
    expect(answersReady(SEVEN)).toBe(true);
    expect(answersReady([...SEVEN.slice(0, 6), '  '])).toBe(false);
    expect(answersReady(SEVEN.slice(0, 6))).toBe(false);
  });

  it('takes one word per hint, never repeated and never the answer', () => {
    let r = newRound(0, SEVEN);
    expect(hintProblem(r, '')).toBe('empty');
    expect(hintProblem(r, 'Eiffel tower')).toBe('words');
    expect(hintProblem(r, 'paris')).toBe('answer');
    // Written another way it's still the answer.
    for (const h of ['ice-cream', 'Icecream']) expect(hintProblem(newRound(0, ['Ice cream']), h)).toBe('answer');
    expect(hintProblem(r, ' Eiffel ')).toBeNull();
    r = step(r, 'Eiffel', false);
    expect(hintProblem(r, 'eiffel')).toBe('repeat');
    expect(giveHint(r, 'eiffel')).toBe(r);
  });

  it('plays the answers in order, one hint before each guess', () => {
    let r = newRound(1, SEVEN);
    expect(judge(r, true)).toBe(r);
    r = step(r, 'France', true);
    expect(r.at).toBe(1);
    expect(r.phase).toBe('hint');
    r = step(r, 'Cold', false);
    expect(r.at).toBe(1);
    r = step(r, 'Cone', true);
    expect(r.at).toBe(2);
    expect(r.hints).toEqual(['France', 'Cold', 'Cone']);
    expect(hintsLeft(r)).toBe(17);
  });

  it('finishes with all seven, 20 hints still counting as finished', () => {
    let r = newRound(0, SEVEN);
    for (let i = 0; i < 13; i++) r = step(r, `w${i}`, false);
    for (let i = 0; i < 7; i++) r = step(r, `x${i}`, true);
    expect(r.hints).toHaveLength(MAX_HINTS);
    expect(r.phase).toBe('done');
    expect(r.bust).toBe(false);
  });

  it('loses the round when the 20th hint was right but answers are left', () => {
    let r = newRound(0, SEVEN);
    for (let i = 0; i < 14; i++) r = step(r, `w${i}`, false);
    for (let i = 0; i < 6; i++) r = step(r, `x${i}`, true);
    expect(r.at).toBe(6);
    expect(r.phase).toBe('done');
    expect(r.bust).toBe(true);
    expect(giveHint(r, 'more')).toBe(r);
  });

  it('loses the round when a 21st hint would be needed', () => {
    let r = newRound(0, SEVEN);
    for (let i = 0; i < MAX_HINTS; i++) r = step(r, `w${i}`, false);
    expect(r.phase).toBe('done');
    expect(r.bust).toBe(true);
    expect(giveHint(r, 'more')).toBe(r);
  });

  it('fewer hints wins the match; a lost round loses; equal is a draw', () => {
    const done = (hinter: 0 | 1, hints: number, bust = false): Round => ({ ...newRound(hinter, SEVEN), hints: Array.from({ length: hints }, (_, i) => `h${i}`), phase: 'done', bust, at: bust ? 3 : 7 });
    expect(matchWinner(done(0, 12), done(1, 15))).toBe(0);
    expect(matchWinner(done(0, 18), done(1, 9))).toBe(1);
    expect(matchWinner(done(0, 20, true), done(1, 20))).toBe(1);
    expect(matchWinner(done(0, 11), done(1, 11))).toBe('draw');
    expect(matchWinner(done(0, 20, true), done(1, 20, true))).toBe('draw');
  });
});
