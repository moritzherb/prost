import { describe, expect, it } from 'vitest';
import { ROOM_CAPS, RULES_CAP } from './protocol';
import { acceptsGuest } from './shared';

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
