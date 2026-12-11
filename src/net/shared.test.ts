import { describe, expect, it } from 'vitest';
import { ROOM_CAPS, RULES_CAP } from './protocol';
import { acceptsGuest, freshState, hostTakes, type Rebase } from './shared';

type S = { g: { turn: number; rules?: { loser: number } } | null };
const rulesOf = (s: S) => s.g?.rules ?? null;
const custom: S = { g: { turn: 0, rules: { loser: 12 } } };
const classic: S = { g: { turn: 0 } };

describe('host check of a guest state (shared rooms)', () => {
  it('a classic game takes moves from any app', () => {
    expect(acceptsGuest(classic, { g: { turn: 1 } }, undefined, rulesOf)).toBe(true);
  });
  it('a custom game takes moves only from phones that can play its rules', () => {
    const next = { g: { turn: 1, rules: { loser: 12 } } };
    expect(acceptsGuest(custom, next, [RULES_CAP], rulesOf)).toBe(true);
    expect(acceptsGuest(custom, next, undefined, rulesOf)).toBe(false);
    expect(acceptsGuest(custom, next, ['other'], rulesOf)).toBe(false);
  });
  it('a guest can never change or drop the rules', () => {
    expect(acceptsGuest(custom, { g: { turn: 1 } }, [RULES_CAP], rulesOf)).toBe(false);
    expect(acceptsGuest(custom, { g: { turn: 1, rules: { loser: 11 } } }, [RULES_CAP], rulesOf)).toBe(false);
    expect(acceptsGuest(classic, { g: { turn: 1, rules: { loser: 12 } } }, [RULES_CAP], rulesOf)).toBe(false);
  });
  it('without a rules check (other games), everything as before', () => {
    expect(acceptsGuest(custom, { g: null }, undefined, undefined)).toBe(true);
  });

  it('each game checks its own capability: a phone from an earlier batch can’t move in a newer game', () => {
    const next = { g: { turn: 1, rules: { loser: 12 } } };
    expect(acceptsGuest(custom, next, [RULES_CAP], rulesOf, ROOM_CAPS.trash)).toBe(false);
    expect(acceptsGuest(custom, next, [RULES_CAP, ROOM_CAPS.trash], rulesOf, ROOM_CAPS.trash)).toBe(true);
  });

  it('a classic quiz takes moves from any app (no rules, no questions of your own)', async () => {
    const { quizRulesInPlay } = await import('../games/pub-quiz/logic');
    const classic = { quiz: { rules: undefined, extra: undefined } };
    expect(acceptsGuest(classic, { quiz: { rules: undefined, extra: undefined } }, undefined, quizRulesInPlay, 'rules-quiz-1')).toBe(true);
  });
});

describe('guest: states that come late or twice', () => {
  it('never goes back to an older state from the same run of the host', () => {
    expect(freshState({ e: 'h1', v: 7 }, 'h1', 6)).toBe(false);
    expect(freshState({ e: 'h1', v: 7 }, 'h1', 7)).toBe(true);
    expect(freshState({ e: 'h1', v: 7 }, 'h1', 8)).toBe(true);
  });
  it('a reloaded host (new run) or an older app (no run id) always counts', () => {
    expect(freshState({ e: 'h1', v: 7 }, 'h2', 0)).toBe(true);
    expect(freshState({ e: 'h1', v: 7 }, undefined, 0)).toBe(true);
    expect(freshState(null, 'h1', 0)).toBe(true);
  });
});

describe('host: a guest move made from an older state', () => {
  type T = { marks: string[] };
  const add: Rebase<T> = (cur, base, next, from) => {
    const mine = next.marks.filter((m) => !base.marks.includes(m));
    return mine.length === 1 && mine[0] === from && !cur.marks.includes(from) ? { marks: [...cur.marks, from] } : null;
  };
  const history = new Map<number, T>([
    [3, { marks: [] }],
    [4, { marks: ['a'] }],
  ]);
  const yes = () => true;
  it('made from the current state: taken as it is', () => {
    expect(hostTakes({ s: { marks: ['a'] }, v: 4 }, { s: { marks: ['a', 'b'] }, base: 4 }, 'b', history, yes)).toEqual({ marks: ['a', 'b'] });
  });
  it('made at the same time as another: made again on the current state, not lost', () => {
    expect(hostTakes({ s: { marks: ['a'] }, v: 4 }, { s: { marks: ['b'] }, base: 3 }, 'b', history, yes, add)).toEqual({ marks: ['a', 'b'] });
  });
  it('turned down without a rebase, when it no longer fits, or when the game check says no', () => {
    expect(hostTakes({ s: { marks: ['a'] }, v: 4 }, { s: { marks: ['b'] }, base: 3 }, 'b', history, yes)).toBeNull();
    expect(hostTakes({ s: { marks: ['a'] }, v: 4 }, { s: { marks: ['a'] }, base: 3 }, 'a', history, yes, add)).toBeNull();
    expect(hostTakes({ s: { marks: ['a'] }, v: 4 }, { s: { marks: ['b'] }, base: 1 }, 'b', history, yes, add)).toBeNull();
    expect(hostTakes({ s: { marks: ['a'] }, v: 4 }, { s: { marks: ['b'] }, base: 3 }, 'b', history, () => false, add)).toBeNull();
  });
});
