import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cardCode } from '../../premium/solo';
import { FEATURES } from '../../premium/catalog';
import { allowedRide } from './premium';
import { dailyBest, dailyDeck, recordDaily } from './daily';
import { answerRide, startRide } from './ride';
import type { Guess } from './logic';

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
});

const codes = (cards: { value: number; suit: string }[]) => cards.map((c) => cardCode(c as never)).join(' ');

describe('Bus Driver daily challenge (free)', () => {
  it('the same day gives everyone the same full deck; another day another one', () => {
    const a = dailyDeck('2026-12-03');
    expect(codes(a)).toBe(codes(dailyDeck('2026-12-03')));
    expect(codes(a)).not.toBe(codes(dailyDeck('2026-12-04')));
    expect(new Set(a.map((c) => cardCode(c))).size).toBe(52);
  });

  it('the fresh decks after the first are fixed by the day too, and differ from it', () => {
    const day = '2026-12-03';
    expect(codes(dailyDeck(day, 1))).toBe(codes(dailyDeck(day, 1)));
    expect(codes(dailyDeck(day, 1))).not.toBe(codes(dailyDeck(day)));
    expect(codes(dailyDeck(day, 2))).not.toBe(codes(dailyDeck(day, 1)));
  });

  it('two drivers making the same guesses on the same day flip the same cards', () => {
    const drive = () => {
      let s = startRide(dailyDeck('2026-12-03'));
      const seen: string[] = [];
      for (let i = 0; i < 60 && !s.done; i++) {
        const guesses: Guess[] = [{ q: 'color', color: 'red' }, { q: 'higher-lower', dir: 'higher' }, { q: 'inside-outside', where: 'inside' }, { q: 'have-it', has: true }, { q: 'suit', suit: 'hearts' }];
        const step = answerRide(s, guesses[s.streak.length], 5, () => dailyDeck('2026-12-03', 1));
        seen.push(cardCode(step.card));
        s = step.state;
      }
      return seen.join(' ');
    };
    expect(drive()).toBe(drive());
  });

  it('keeps the fewest cards of the day; a new day starts again', () => {
    expect(dailyBest('2026-12-03')).toBeNull();
    expect(recordDaily(30, '2026-12-03')).toEqual({ best: 30, isBest: true });
    expect(recordDaily(40, '2026-12-03')).toEqual({ best: 30, isBest: false });
    expect(recordDaily(12, '2026-12-03')).toEqual({ best: 12, isBest: true });
    expect(dailyBest('2026-12-03')).toBe(12);
    expect(dailyBest('2026-12-04')).toBeNull();
    expect(recordDaily(50, '2026-12-04')).toEqual({ best: 50, isBest: true });
  });

  it('a damaged saved best counts as none', () => {
    for (const bad of ['{"day":"2026-12-03","best":-4}', '{"day":"2026-12-03","best":"7"}', '"x"', 'null']) {
      mem.set('prost:bus-driver:daily', bad);
      expect(dailyBest('2026-12-03')).toBeNull();
    }
  });

  it('needs no Premium: the daily ride is the classic road at the classic length, and no feature gates it', () => {
    expect(allowedRide({ road: 'classic', length: 'classic' }, () => false)).toEqual({ road: 'classic', length: 'classic' });
    expect(Object.keys(FEATURES).filter((id) => id.startsWith('bus-driver.') && /daily/.test(id))).toEqual([]);
  });
});
