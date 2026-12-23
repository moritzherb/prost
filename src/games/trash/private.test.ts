import { describe, expect, it } from 'vitest';
import { hostStep } from '../../net/hosted';
import { BLANK, tableHosted } from '../../net/table';
import { newGame } from './logic';
import { TABLE } from './TrashOnline';

const seats = ['a', 'b'].map((id) => ({ id, name: id.toUpperCase(), avatar: '🙂', color: '#000' }));
const start = () => ({ g: newGame(0), seats });
const game = tableHosted(TABLE);

describe('Trash: face-down cards and the stock stay on the host', () => {
  it('no phone, a player’s own included, is sent a face-down card or the stock', () => {
    const s = start();
    for (const id of ['a', 'b', 'watcher']) {
      const v = game.viewFor(s, id).g!;
      expect(v.stock).toHaveLength(s.g.stock.length);
      expect(v.stock.every((c) => c === BLANK)).toBe(true);
      v.sides.forEach((side) => side.forEach((x) => expect(x.up ? x.card : x.card === BLANK).toBeTruthy()));
      // Not one hidden card's face in what's sent (the discard pile is face up).
      const sent = JSON.stringify(v);
      const hiddenCards = [...s.g.stock, ...s.g.sides.flat().filter((x) => !x.up).map((x) => x.card)];
      const shown = new Set(s.g.discard.map((c) => JSON.stringify(c)));
      for (const c of hiddenCards) if (!shown.has(JSON.stringify(c))) expect(sent.includes(JSON.stringify(c))).toBe(false);
    }
  });

  it('only the player on turn moves; the host draws for them', () => {
    const s = start();
    const box = { s, v: 0 };
    const turn = s.g.turn;
    const other = seats[1 - turn].id;
    expect(hostStep(game, box, { k: 'move', m: { k: 'draw' } }, other, false)).toBeNull();
    expect(hostStep(game, box, { k: 'move', m: { k: 'draw' } }, 'watcher', false)).toBeNull();
    const ok = hostStep(game, box, { k: 'move', m: { k: 'draw' } }, seats[turn].id, false);
    expect(ok?.s?.g?.hand).toEqual(s.g.stock[0]);
    // The drawn card is in the open now; the rest of the stock still isn't.
    const v = game.viewFor(ok!.s, other).g!;
    expect(v.hand).toEqual(s.g.stock[0]);
    expect(v.stock.every((c) => c === BLANK)).toBe(true);
  });

  it('a guest can’t replace the state, and garbage is dropped', () => {
    const box = { s: start(), v: 0 };
    expect(hostStep(game, box, { k: 'host', f: () => ({ g: null, seats: [] }) } as never, 'b', false)).toBeNull();
    expect(hostStep(game, box, { k: 'move', m: { k: 'next' } }, 'a', false)).toBeNull();
    expect(hostStep(game, box, { k: 'move', m: { k: 'place', at: 'x' } } as never, 'a', false)).toBeNull();
    expect(hostStep(game, box, null as never, 'b', false)).toBeNull();
  });
});
