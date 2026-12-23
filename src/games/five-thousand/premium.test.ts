import { describe, expect, it } from 'vitest';
import { canStop, newGame, roll, rulesOf, setAside, sideOf, type Face, type Game } from './logic';
import { acceptsGuest } from '../../net/shared';
import { ROOM_CAPS } from '../../net/protocol';
import { allowedRules, checkedGame, cleanRules, DEFAULT_RULES, nextTeam, roomGame, roomRulesOf, teamSeats } from './premium';

/** A fixed roll: rand values picking these faces in order. */
const dice = (...faces: Face[]) => {
  const all: Face[] = [9, 10, 11, 12, 13, 14];
  const q = faces.map((f) => (all.indexOf(f) + 0.5) / 6);
  return () => q.shift() ?? 0;
};

describe('custom rules', () => {
  it('keeps the classic rules for everyone', () => {
    expect(allowedRules(DEFAULT_RULES, () => false)).toEqual(DEFAULT_RULES);
    expect(allowedRules({ target: 3000, entry: 0, penalty: 0 }, () => false)).toEqual(DEFAULT_RULES);
  });
  it('lets Premium set target, entry and penalty, in steps that can be scored', () => {
    expect(cleanRules({ target: 10000, entry: 350, penalty: 0 })).toEqual({ target: 10000, entry: 350, penalty: 0 });
    expect(cleanRules({ target: 3020, entry: 1234, penalty: -5 })).toEqual({ target: 3000, entry: 1000, penalty: 0 });
    expect(cleanRules('junk')).toEqual(DEFAULT_RULES);
  });
  it('plays with them: a 3000 target is won at exactly 3000, entry 0 lets you bank anything', () => {
    let g: Game = newGame(2, 0, { rules: { target: 3000, entry: 0, penalty: 0 } });
    expect(rulesOf(g).target).toBe(3000);
    expect(canStop(g, 50)).toBe(true);
    g = { ...g, scores: [2900, 0] };
    g = roll(g, dice(14, 9, 10, 11, 12)); // one Ace: exactly the 100 still needed
    expect(g.end?.kind).toBe('won');
    expect(g.scores[0]).toBe(3000);
  });
  it('custom penalty for a first roll without points', () => {
    let g: Game = newGame(2, 0, { rules: { target: 5000, entry: 500, penalty: 150 } });
    g = { ...g, scores: [1000, 0], opened: [true, false] };
    g = roll(g, dice(9, 10, 11, 12, 9));
    expect(g.scores[0]).toBe(850);
  });
});

describe('team mode', () => {
  it('offers only team counts that split the crew evenly', async () => {
    const { teamCounts } = await import('./premium');
    expect(teamCounts(4)).toEqual([2]);
    expect(teamCounts(6)).toEqual([2, 3]);
    expect(teamCounts(5)).toEqual([]);
    expect(teamCounts(8)).toEqual([2, 4]);
  });
  it('seats teams in turn: 1st, 2nd, … team, then round again', () => {
    expect(teamSeats(4, 2)).toEqual([0, 1, 0, 1]);
    expect(teamSeats(6, 3)).toEqual([0, 1, 2, 0, 1, 2]);
    expect(teamSeats(3, 2)).toBeNull(); // every team needs at least two players
    // Uneven teams would give one team more turns: only equal teams.
    expect(teamSeats(5, 2)).toBeNull();
    expect(teamSeats(6, 2)).toEqual([0, 1, 0, 1, 0, 1]);
  });
  it('teammates add to one score; the team plays to the target picked', () => {
    let g: Game = newGame(4, 0, { rules: { target: 3000, entry: 500, penalty: 300 }, teams: [0, 1, 0, 1] });
    expect(rulesOf(g).target).toBe(3000);
    expect(g.scores).toEqual([0, 0]);
    expect(sideOf(g, 2)).toBe(0);
    g = roll(g, dice(14, 14, 14, 9, 10)); // three Aces: 1000
    g = setAside(g, [0, 1, 2], 'stop');
    expect(g.scores).toEqual([1000, 0]);
    expect(g.opened).toEqual([true, false]);
  });
  it('a tap moves a player to the next team and swaps one back, so teams stay equal', () => {
    expect(nextTeam([0, 1, 0, 1], 0, 2)).toEqual([1, 0, 0, 1]);
    expect(nextTeam([0, 1, 0, 1, 2, 2], 4, 3)).toEqual([2, 1, 0, 1, 0, 2]);
    expect(teamSeats(4, 2, [1, 1, 0, 0])).toEqual([1, 1, 0, 0]);
    expect(teamSeats(4, 2, [1, 1, 1, 0])).toEqual([0, 1, 0, 1]); // unequal: back to turn by turn
  });
  it('a game from before teams (no rules, no sides) plays as always', () => {
    const old = { ...newGame(2, 0), rules: undefined, side: undefined } as unknown as Game;
    expect(rulesOf(old)).toEqual(DEFAULT_RULES);
    expect(sideOf(old, 1)).toBe(1);
  });

  describe('in a room', () => {
    const all = () => true;
    it('the classic room game carries no rules key (older phones play it as before)', () => {
      const g = roomGame(3, 1, { rules: DEFAULT_RULES, teams: 0 }, all, false);
      expect('rules' in g).toBe(false);
      expect('side' in g).toBe(false);
      expect(g.current).toBe(1);
    });
    it('Premium rules and teams in the room, checked when the host deals', () => {
      const r = { target: 3000, entry: 300, penalty: 100 };
      expect(roomGame(4, 0, { rules: r, teams: 0 }, all, false).rules).toEqual(r);
      const t = roomGame(4, 0, { rules: r, teams: 2 }, all, false);
      expect(t.side).toEqual([0, 1, 0, 1]);
      expect(rulesOf(t).target).toBe(r.target);
      // Without Premium (it ran out before the deal): the classic game.
      expect('rules' in roomGame(4, 0, { rules: r, teams: 2 }, () => false, false)).toBe(false);
      // Uneven teams: no teams.
      expect('side' in roomGame(5, 0, { rules: DEFAULT_RULES, teams: 2 }, all, false)).toBe(false);
    });
    it('the teams the host picked are the teams dealt', () => {
      expect(roomGame(4, 0, { rules: DEFAULT_RULES, teams: 2, sides: [1, 1, 0, 0] }, all, false).side).toEqual([1, 1, 0, 0]);
    });
    it('an older app in the room: the classic game', () => {
      expect('rules' in roomGame(4, 0, { rules: { target: 3000, entry: 300, penalty: 100 }, teams: 2 }, all, true)).toBe(false);
    });
    it('rules and teams from the host are checked again: anything damaged fails safe', () => {
      const g = newGame(4, 0, { rules: { target: 3000, entry: 500, penalty: 300 } });
      expect(checkedGame({ ...g, rules: { target: 99999, entry: -5, penalty: 'x' } as never })?.rules).toEqual({ target: 20000, entry: 0, penalty: 300 });
      const t = newGame(4, 0, { teams: [0, 1, 0, 1] });
      expect(checkedGame(t)).toEqual(t);
      expect(checkedGame({ ...t, side: [0, 0, 0, 1] })).toBeNull();
      expect(checkedGame({ ...t, rules: { ...rulesOf(t), target: 3000 } })?.rules?.target).toBe(3000);
      const classic = newGame(2, 0);
      expect(checkedGame(classic)).toBe(classic);
    });
    it('a game that doesn’t fit the room’s seats fails safe (the seat list changed, or a turn past the last seat)', () => {
      const t = newGame(4, 0, { teams: [0, 1, 0, 1] });
      expect(checkedGame(t, 4)).toEqual(t);
      expect(checkedGame(t, 3)).toBeNull();
      expect(checkedGame({ ...t, current: 4 }, 4)).toBeNull();
      const classic = newGame(3, 0);
      expect(checkedGame(classic, 3)).toBe(classic);
      expect(checkedGame(classic, 2)).toBeNull();
      expect(checkedGame({ ...classic, current: -1 }, 3)).toBeNull();
    });
    it('a guest move can never change the rules, and a phone without the capability can’t play a custom game', () => {
      const custom = { g: newGame(2, 0, { rules: { target: 3000, entry: 500, penalty: 300 } }) };
      const next = { g: roll(custom.g, dice(13, 9, 9, 10, 10)) };
      expect(acceptsGuest(custom, next, [ROOM_CAPS['five-thousand']], roomRulesOf, ROOM_CAPS['five-thousand'])).toBe(true);
      expect(acceptsGuest(custom, next, [], roomRulesOf, ROOM_CAPS['five-thousand'])).toBe(false);
      expect(acceptsGuest(custom, { g: { ...next.g, rules: DEFAULT_RULES } }, [ROOM_CAPS['five-thousand']], roomRulesOf, ROOM_CAPS['five-thousand'])).toBe(false);
      const classic = { g: newGame(2, 0) };
      expect(acceptsGuest(classic, { g: roll(classic.g, dice(13, 9, 9, 10, 10)) }, undefined, roomRulesOf, ROOM_CAPS['five-thousand'])).toBe(true);
    });
  });
});
