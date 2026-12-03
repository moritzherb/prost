import { describe, expect, it } from 'vitest';
import { bid, chooseTrump, forbiddenBid, maxRounds, newGame, playCard, takeTrick, type Game, type SpellRules } from './logic';
import { allowedSpell, CLASSIC_SPELL, cleanSpell } from './premium';

/** Plays a whole round: each seat bids 0, then plays its first legal card, trick by trick. */
function playRound(g: Game): Game {
  // An Archmage turned up: the dealer picks trump first.
  let x = g.phase === 'trump' ? chooseTrump(g, g.dealer, 'fire') : g;
  while (x.phase === 'bidding') {
    const n = forbiddenBid(x) === 0 ? 1 : 0;
    x = bid(x, x.turn, n);
  }
  while (x.phase === 'playing') {
    if (x.taking != null) {
      x = takeTrick(x);
      continue;
    }
    const seat = x.turn;
    const before = x;
    for (const c of x.hands[seat]) {
      x = playCard(x, seat, c.id);
      if (x !== before) break;
    }
  }
  return x;
}

describe('Spellbound Premium', () => {
  it('a set number of rounds, and how many cards each round: rising, falling or always the same', () => {
    const rising = newGame(4, false, undefined, { ...CLASSIC_SPELL, rounds: 3 });
    expect(rising.rounds).toBe(3);
    expect(rising.hands[0]).toHaveLength(1);
    const falling = newGame(4, false, undefined, { ...CLASSIC_SPELL, rounds: 5, deal: 'falling' });
    expect(falling.hands[0]).toHaveLength(5);
    const fixed = newGame(4, false, undefined, { ...CLASSIC_SPELL, rounds: 4, deal: 'fixed', fixed: 3 });
    expect(fixed.hands.every((h) => h.length === 3)).toBe(true);
    expect(forbiddenBid({ ...fixed, phase: 'bidding', bids: [0, 0, 0, null], turn: 3 })).toBe(3);
  });

  it('team mode: partners sit across, and a team scores its bids and tricks together', () => {
    const g = playRound(newGame(4, false, undefined, { ...CLASSIC_SPELL, rounds: 2, teams: true }));
    expect(g.phase).toBe('summary');
    // Seats 0 and 2 are one team, 1 and 3 the other: partners always score the same.
    expect(g.scores[0]).toBe(g.scores[2]);
    expect(g.scores[1]).toBe(g.scores[3]);
  });

  it('only real values; teams only with 4 or 6; without Premium the classic game', () => {
    expect(cleanSpell({ rounds: 99, deal: 'x', fixed: 0, teams: 'yes' }, 4)).toEqual({ ...CLASSIC_SPELL, rounds: maxRounds(4) });
    expect(cleanSpell({ teams: true }, 5).teams).toBe(false);
    const r: SpellRules = { rounds: 4, deal: 'fixed', fixed: 2, teams: true };
    expect(allowedSpell(r, 4, () => false)).toEqual({ ...CLASSIC_SPELL, rounds: maxRounds(4) });
    expect(allowedSpell(r, 4, (id) => id === 'spellbound.teams')).toEqual({ ...CLASSIC_SPELL, rounds: maxRounds(4), teams: true });
    expect(allowedSpell(r, 4, () => true)).toEqual(r);
  });
});
