import { describe, expect, it } from 'vitest';
import { hostStep } from '../../net/hosted';
import { BLANK, tableHosted } from '../../net/table';
import { canPlay, newGame } from './logic';
import { TABLE } from './Vierer';

const seats = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), avatar: '🙂', color: '#000' }));
const game = tableHosted(TABLE);

describe('4er: private hands', () => {
  it('each phone gets its own hand, the others only as counts', () => {
    const s = { g: newGame(0), seats };
    for (const [me, seat] of seats.entries()) {
      const v = game.viewFor(s, seat.id).g!;
      expect(v.hands[me]).toEqual(s.g.hands[me]);
      const sent = JSON.stringify(v);
      for (const [i, h] of s.g.hands.entries()) {
        expect(v.hands[i]).toHaveLength(h.length);
        if (i !== me) {
          expect(v.hands[i].every((c) => c === BLANK)).toBe(true);
          expect(h.some((c) => sent.includes(JSON.stringify(c)))).toBe(false);
        }
      }
    }
  });

  it('only the caller calls, and a card is played only by its holder', () => {
    const s = { g: newGame(0), seats };
    const box = { s, v: 0 };
    const caller = s.g.caller;
    const notCaller = seats[(caller + 1) % 4].id;
    expect(hostStep(game, box, { k: 'move', m: { k: 'call', round: 'tricks' } }, notCaller, false)).toBeNull();
    const called = hostStep(game, box, { k: 'move', m: { k: 'call', round: 'tricks' } }, seats[caller].id, false);
    expect(called?.s?.g?.round).toBe('tricks');
    const g = called!.s!.g!;
    const lead = g.hands[g.turn].find((c) => canPlay(g, g.turn, c))!;
    const other = seats[(g.turn + 1) % 4].id;
    expect(hostStep(game, called!, { k: 'move', m: { k: 'play', card: lead } }, other, false)).toBeNull();
    expect(hostStep(game, called!, { k: 'move', m: { k: 'play', card: lead } }, seats[g.turn].id, false)).not.toBeNull();
  });
});
