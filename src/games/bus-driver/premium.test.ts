import { describe, expect, it } from 'vitest';
import { newDeck } from '../../lib/cards';
import { allowedSlots, answerBoard, startBoard } from './board';
import { answerRide, startRide } from './ride';
import { allowedRide, boardLayout, classicQuestions, cleanRide, type RideSetup } from './premium';

describe('ride lengths', () => {
  it('lay out the boards: short, classic (today’s) and long', () => {
    expect(boardLayout('diamond', 'classic').rows).toEqual([1, 2, 3, 2, 1]);
    expect(boardLayout('diamond', 'short').rows).toEqual([1, 2, 1]);
    expect(boardLayout('diamond', 'long').rows).toEqual([1, 2, 3, 4, 3, 2, 1]);
    expect(boardLayout('zigzag', 'long').rows).toEqual([1, 2, 1, 2, 1, 2, 1]);
    expect(boardLayout('zigzag', 'long').questions).toEqual(['color', 'higher-lower', 'color', 'higher-lower', 'color', 'higher-lower', 'color']);
  });
  it('give the classic road 3, 5 or 8 questions', () => {
    expect(classicQuestions('short')).toEqual(['color', 'higher-lower', 'inside-outside']);
    expect(classicQuestions('classic')).toHaveLength(5);
    expect(classicQuestions('long')).toHaveLength(8);
  });
  it('follow the road on a long diamond: only the touching cards', () => {
    const s = startBoard('diamond', newDeck(), 'long');
    expect(s.rows).toEqual([1, 2, 3, 4, 3, 2, 1]);
    const walk = { ...s, path: [0, 1, 2] };
    expect(allowedSlots(walk)).toEqual([2, 3]);
    expect(allowedSlots({ ...s, path: [0, 1, 2, 3] })).toEqual([2]);
  });
  it('never cost more than 5 sips for a miss, however long the ride', () => {
    const s = { ...startBoard('zigzag', newDeck(), 'long'), path: [0, 0, 0, 0, 0, 0] };
    const last = s.cards[6][0];
    const red = last.suit === 'hearts' || last.suit === 'diamonds';
    const miss = answerBoard(s, 0, { q: 'color', color: red ? 'black' : 'red' })!;
    expect(miss.outcome).toBe('wrong');
    expect(miss.sips).toBe(5);
  });
  it('caps the classic road’s sips at 5 too, and can keep the run on a miss', () => {
    const deck = newDeck();
    const s = { ...startRide(deck), streak: deck.slice(40, 47) };
    const card = s.deck[0];
    const wrong = answerRide(s, { q: 'color', color: card.suit === 'hearts' || card.suit === 'diamonds' ? 'black' : 'red' }, 8, undefined, 'stay');
    expect(wrong.result.sips).toBe(5);
    expect(wrong.state.streak).toHaveLength(7);
  });
});

describe('allowedRide', () => {
  const free: RideSetup = { road: 'classic', length: 'classic' };
  it('keeps the classic road and length for everyone', () => {
    expect(allowedRide(free, () => false)).toEqual(free);
  });
  it('turns Premium roads, lengths and custom rides back for free users', () => {
    expect(allowedRide({ road: 'diamond', length: 'long', ride: { road: 'diamond', length: 'long', onWrong: 'start' } }, () => false)).toEqual(free);
  });
  it('keeps them with Premium; a custom ride decides the road and length', () => {
    const ride = { road: 'zigzag' as const, length: 'short' as const, onWrong: 'start' as const };
    expect(allowedRide({ road: 'classic', length: 'classic', ride }, () => true)).toEqual({ road: 'zigzag', length: 'short', ride });
  });
});

describe('custom rides', () => {
  it('keeps a valid ride', () => {
    const r = { road: 'classic', length: 'classic', onWrong: 'stay', questions: ['color', 'have-it', 'inside-outside', 'suit'] };
    expect(cleanRide(r)).toEqual(r);
  });
  it('refuses questions that can’t be asked yet, and bad values', () => {
    expect(cleanRide({ road: 'classic', length: 'classic', onWrong: 'start', questions: ['inside-outside'] })).toBeNull();
    expect(cleanRide({ road: 'classic', length: 'classic', onWrong: 'start', questions: ['higher-lower'] })).toBeNull();
    expect(cleanRide({ road: 'classic', length: 'classic', onWrong: 'start', questions: [] })).toBeNull();
    expect(cleanRide({ road: 'classic', length: 'classic', onWrong: 'start', questions: Array(9).fill('color') })).toBeNull();
    expect(cleanRide({ road: 'bridge', length: 'classic', onWrong: 'start' })).toBeNull();
    expect(cleanRide({ road: 'diamond', length: 'huge', onWrong: 'start' })).toBeNull();
    expect(cleanRide({ road: 'diamond', length: 'short', onWrong: 'maybe' })).toBeNull();
  });
  it('a miss on a board road always starts over (the rule is only for the classic road)', () => {
    expect(cleanRide({ road: 'zigzag', length: 'long', onWrong: 'stay' })).toEqual({ road: 'zigzag', length: 'long', onWrong: 'start' });
  });
  it('drops questions on a board road (the board decides them)', () => {
    expect(cleanRide({ road: 'diamond', length: 'short', onWrong: 'start', questions: ['color'] })).toEqual({ road: 'diamond', length: 'short', onWrong: 'start' });
  });
});

describe('custom board rides: a question per row', () => {
  it('keeps each row’s question on Diamond and 1-2-1-2-1, and the board asks them', () => {
    const rows = ['color', 'color', 'higher-lower', 'color', 'higher-lower'] as const;
    const r = { road: 'diamond' as const, length: 'classic' as const, onWrong: 'start' as const, rows: [...rows] };
    expect(cleanRide(r)).toEqual(r);
    expect(boardLayout('diamond', 'classic', [...rows]).questions).toEqual([...rows]);
    expect(startBoard('diamond', newDeck(), 'classic', [...rows]).questions).toEqual([...rows]);
    const zig = { road: 'zigzag' as const, length: 'short' as const, onWrong: 'start' as const, rows: ['color', 'higher-lower', 'higher-lower'] as ('color' | 'higher-lower')[] };
    expect(cleanRide(zig)).toEqual(zig);
  });
  it('refuses rows that don’t fit the board or start with higher or lower', () => {
    const base = { road: 'diamond' as const, length: 'classic' as const, onWrong: 'start' as const };
    expect(cleanRide({ ...base, rows: ['color', 'color'] })).toBeNull();
    expect(cleanRide({ ...base, rows: ['higher-lower', 'color', 'color', 'color', 'color'] })).toBeNull();
    expect(cleanRide({ ...base, rows: ['color', 'suit', 'color', 'color', 'color'] })).toBeNull();
  });
  it('plays a ride saved before rows existed on the road’s usual questions', () => {
    const old = cleanRide({ road: 'zigzag', length: 'classic', onWrong: 'start' })!;
    expect(old.rows).toBeUndefined();
    expect(boardLayout('zigzag', 'classic', old.rows).questions).toEqual(['color', 'higher-lower', 'color', 'higher-lower', 'color']);
  });
});
