import { expect, it } from 'vitest';
import { hostStep } from '../../net/hosted';
import { tableHosted } from '../../net/table';
import { newGame, type Game } from './logic';
import { TABLE } from './LowTideOnline';

const seats = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase(), avatar: '🙂', color: '#000' }));
const game = tableHosted(TABLE);
/** Every card is different from what a hidden one is sent as, so that a leak shows. */
const start = () => {
  const g = newGame(3);
  return { g: { ...g, stock: g.stock.map(() => 7), beaches: g.beaches.map((b) => b.map((_, i) => ({ n: 9, up: i === 0 }))) } as Game, seats };
};

it('no phone, a player’s own included, is sent a face-down card or the stock', () => {
  const s = start();
  for (const id of ['a', 'b', 'c', 'watcher']) {
    const v = game.viewFor(s, id).g!;
    expect(v.stock).toEqual(s.g.stock.map(() => 0));
    for (const b of v.beaches) expect(b).toEqual(b.map((_, i) => (i === 0 ? { n: 9, up: true } : { n: 0, up: false })));
  }
});

it('everyone turns their own two at the same time; afterwards only the one on turn moves', () => {
  let box: { s: ReturnType<typeof start>; v: number } = { s: { g: newGame(3), seats }, v: 0 };
  const send = (id: string, m: unknown) => hostStep(game, box as never, { k: 'move', m } as never, id, false) as typeof box | null;
  for (const id of ['c', 'a', 'b', 'b', 'c', 'a']) {
    const at = box.s.g.beaches['abc'.indexOf(id)].findIndex((x) => !x!.up);
    box = send(id, { k: 'turn', at })!;
  }
  expect(box.s.g.phase).toBe('draw');
  const on = 'abc'[box.s.g.turn];
  for (const id of ['a', 'b', 'c', 'watcher']) if (id !== on) expect(send(id, { k: 'draw' })).toBeNull();
  expect(send(on, { k: 'draw' })!.s.g.hand).toBe(box.s.g.stock[0]);
});

it('a guest can’t replace the state, and garbage is dropped', () => {
  const box = { s: start(), v: 0 };
  for (const a of [null, 5, { k: 'move' }, { k: 'move', m: null }, { k: 'move', m: { k: 'turn', at: '1' } }, { k: 'host', f: () => ({ g: null, seats: [] }) }]) expect(hostStep(game, box as never, a as never, 'b', false)).toBeNull();
});
