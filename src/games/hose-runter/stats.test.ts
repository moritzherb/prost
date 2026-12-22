import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { FEATURES, unlocked } from '../../premium/catalog';
import { addGame, cleanStats, EMPTY_STATS, summary } from './stats';
import type { Seat } from './logic';
import HoseStats from './HoseStatsView';

const seat = (id: string, lost: number, out = true): Seat => ({ id, name: id.toUpperCase(), avatar: '', color: '', lives: out ? 0 : 1, out, lost });

describe('Pants Down stats', () => {
  it('counts games, wins, losses, lives lost and the best win for this phone', () => {
    let s = addGame(EMPTY_STATS, [seat('me', 2, false), seat('ana', 6)], 'me', 'me', 'g1');
    s = addGame(s, [seat('me', 6), seat('ana', 3, false)], 'ana', 'me', 'g2');
    s = addGame(s, [seat('me', 1, false), seat('ben', 6)], 'me', 'me', 'g3');
    const v = summary(s, 'me');
    expect(v).toMatchObject({ games: 3, wins: 2, losses: 1, rate: 67, lost: 9, average: 3, best: 1 });
    // Everyone else, most games first; this phone isn't in its own breakdown.
    expect(v.players).toEqual([
      { id: 'ana', name: 'ANA', games: 2, wins: 1, lost: 9 },
      { id: 'ben', name: 'BEN', games: 1, wins: 0, lost: 6 },
    ]);
  });

  it('counts the same game once', () => {
    const s = addGame(EMPTY_STATS, [seat('me', 2, false), seat('ana', 6)], 'me', 'me', 'g1');
    expect(addGame(s, [seat('me', 2, false), seat('ana', 6)], 'me', 'me', 'g1')).toBe(s);
  });

  it('a table phone that didn’t play only adds to the players', () => {
    const s = addGame(EMPTY_STATS, [seat('ana', 2, false), seat('ben', 6)], 'ana', 'table', 'g1');
    expect(summary(s, 'table')).toMatchObject({ games: 0, wins: 0, losses: 0, rate: 0, lost: 0, average: 0, best: null });
    expect(s.players.ana).toEqual({ name: 'ANA', games: 1, wins: 1, lost: 2 });
  });

  it('a seat from an older host without the count adds no lives lost', () => {
    const old: Seat = { id: 'me', name: 'Me', avatar: '', color: '', lives: 0, out: true };
    expect(addGame(EMPTY_STATS, [old], null, 'me', 'g1')).toMatchObject({ games: 1, wins: 0, lost: 0 });
  });

  it('reads damaged storage as empty or cleaned numbers', () => {
    expect(cleanStats(null)).toEqual(EMPTY_STATS);
    expect(cleanStats('x')).toEqual(EMPTY_STATS);
    expect(cleanStats({ games: 2, wins: 5, lost: -1, best: 'a', players: { a: { name: 3, games: 1.5 }, b: null } })).toEqual({
      games: 2,
      wins: 2,
      lost: 0,
      best: null,
      players: { a: { name: '', games: 1, wins: 0, lost: 0 } },
      last: null,
    });
  });

  it('is Premium under the existing subscription, kept on the phone', () => {
    expect(FEATURES['hose-runter.stats']).toMatchObject({ area: 'hose-runter', requires: 'premium', offline: true, cloud: false });
    expect(unlocked('hose-runter.stats', new Set())).toBe(false);
    expect(unlocked('hose-runter.stats', new Set(['no_ads']))).toBe(false);
    expect(unlocked('hose-runter.stats', new Set(['premium']))).toBe(true);
  });

  it('shows a locked row to free users', () => {
    const html = renderToStaticMarkup(createElement(HoseStats, { myId: 'me' }));
    expect(html).toContain('Your stats');
    expect(html).toContain('Wins, lives lost, your best game and everyone you played with');
    expect(html).not.toContain('Games:');
  });
});
