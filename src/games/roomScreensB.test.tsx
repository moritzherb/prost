import type { Context, ComponentType } from 'react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fire, phone as stored, show, type FakeNode } from '../testDom';
import { load, save } from '../lib/storage';
import type { Card } from '../lib/cards';
import { CAPS } from '../net/protocol';
import { AppProvider } from '../state/AppState';
import * as el from './elevens/logic';
import * as gin from './gin/logic';
import * as kc from './kings-corner/logic';
import * as kemps from './kemps/logic';
import * as six from './six-stack/logic';
import * as spn from './spoons/logic';
import * as bj from './twenty-one/logic';
import * as vr from './vierer/logic';
import * as xo from './cross-out/logic';
import * as lt from './low-tide/logic';
import type { State as Who } from './who-am-i/logic';

/* As roomScreens.test.tsx, for the other room games: the host's phone and the guests' phones at one
 * table, each running the game's real screen; messages go over a pretend room (in order, 5 ms late). */
vi.mock('../net/RoomProvider', async () => {
  const { createContext, useContext } = await import('react');
  const Room = createContext({});
  return { Room, useRoom: () => useContext(Room) };
});
/** What the end screens report for the profile and the server (components/Finished.tsx). */
const ended: { game: string; end?: boolean; winner?: string | null }[] = [];
vi.mock('../components/Finished', async (original) => ({
  ...(await original<object>()),
  default: (p: (typeof ended)[number]) => {
    ended.push(p);
    return null;
  },
}));
const { Room } = (await import('../net/RoomProvider')) as unknown as { Room: Context<unknown> };
const screens = {
  vr: (await import('./vierer/Vierer')).default,
  xo: (await import('./cross-out/CrossOut')).default,
  kc: (await import('./kings-corner/KingsCorner')).default,
  el: (await import('./elevens/Elevens')).default,
  bj: (await import('./twenty-one/TwentyOne')).default,
  gin: (await import('./gin/Gin')).default,
  six: (await import('./six-stack/SixStack')).default,
  spn: (await import('./spoons/Spoons')).default,
  kemps: (await import('./kemps/Kemps')).default,
  lt: (await import('./low-tide/LowTideOnline')).default,
  who: (await import('./who-am-i/WhoAmI')).default,
} satisfies Record<string, ComponentType>;

type Ear = (data: unknown, from: string) => void;
type Phone = Awaited<ReturnType<typeof show>>;
const names = ['Lena', 'Tom', 'Mia', 'Ben', 'Eva', 'Jan'];
const people = names.map((name, i) => ({ id: `m${i}`, name, avatar: '🙂', color: '#d33' }));
const open: Phone[] = [];

/** `n` phones in the room, the first one the host's. */
function table(game: keyof typeof screens, n = 3) {
  const members = people.slice(0, n).map((s, i) => ({ ...s, host: i === 0, online: true, caps: CAPS }));
  const ears = new Map<string, Set<Ear>>();
  const send = (to: string, from: string, data: unknown) => {
    const text = JSON.stringify(data);
    setTimeout(() => act(() => [...(ears.get(to) ?? [])].forEach((hear) => hear(JSON.parse(text), from))), 5);
    return true;
  };
  const Game = screens[game];
  const on = async (i: number) => {
    const me = people[i].id;
    const room = {
      status: 'open', role: i ? 'guest' : 'host', code: 'TEST', myId: me, members, message: null,
      onGame: (hear: Ear) => {
        const mine = ears.get(me) ?? new Set();
        ears.set(me, mine.add(hear));
        return () => void mine.delete(hear);
      },
      sendTo: (to: string, data: unknown) => send(to, me, data),
      sendToHost: (data: unknown) => send('m0', me, data),
    };
    const p = await show(
      <AppProvider>
        <Room.Provider value={room}>
          <Game />
        </Room.Provider>
      </AppProvider>,
    );
    open.push(p);
    await settle(p);
    return p;
  };
  let n1 = Date.now() + 1e6;
  /** A game message from guest `i`, as its phone would send it (or a made-up one). */
  const move = (i: number, a: unknown) => send('m0', `m${i}`, { g: game, type: 'act', a, n: ++n1 });
  return { on, send, move };
}
/** A message there and the answer back, with the screens drawn in between. */
const settle = async (p: Phone) => {
  for (let k = 0; k < 4; k++) await p.wait(10);
};
const text = (p: Phone) => p.box.textContent;
const buttons = (p: Phone) => p.box.querySelectorAll('button');
const button = (p: Phone, label: string | RegExp) =>
  buttons(p).find((b) => [b.textContent, b.getAttribute('aria-label') ?? ''].some((s) => (typeof label === 'string' ? s.trim() === label : label.test(s)))) as FakeNode;
const press = (p: Phone, label: string | RegExp) => {
  const b = button(p, label);
  if (!b) throw new Error(`no button ${label} in: ${text(p)}`);
  if (!b.hasAttribute('disabled')) fire(b, 'click');
};
const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });
/** The host's whole game, as it is saved for a reload. */
const state = <S,>(game: string) => load<{ box: { s: S } } | null>(`${game}:hosted`, null)!.box.s;
const put = (game: string, s: unknown) => save(`${game}:hosted`, { code: 'TEST', box: { s, v: 1 } });

beforeEach(() => {
  stored.clear();
  ended.length = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(async () => {
  for (const p of open.splice(0)) await p.close();
  vi.useRealTimers();
});

describe('4er', () => {
  /** The Jacks round just dealt: the round before ended with a Queen in its last trick. */
  const jacks = () => {
    let g = vr.newGame(0);
    while (g.phase !== 'jacks') g = g.phase === 'call' ? vr.call(g, g.caller, (['king', 'tricks', 'queens'] as const)[g.played.length]) : vr.play(g, g.turn, g.hands[g.turn].find((x) => vr.canPlay(g, g.turn, x))!);
    return g;
  };

  it('the last trick is called out once, not again after every card of the Jacks round', async () => {
    put('vr', { g: jacks(), seats: people.slice(0, 4) });
    const { on, move } = table('vr', 4);
    const host = await on(0);
    const guest = await on(1);
    const callouts = () => guest.box.querySelectorAll('.vr-callout').length;
    expect(callouts()).toBe(1);
    await host.wait(8000);
    for (let k = 0; k < 6; k++) {
      const { g } = state<{ g: vr.Game }>('vr');
      const m = vr.canMove(g, g.turn) ? { k: 'play', card: g.hands[g.turn].find((x) => vr.canPlay(g, g.turn, x)) } : { k: 'skip' };
      move(g.turn, { k: 'move', m });
      await settle(host);
      expect(state<{ g: vr.Game }>('vr').g.seq).toBe(g.seq + 1);
      expect(callouts()).toBe(0);
      await host.wait(3000);
    }
  });

  it('a made-up round from a guest is not played', async () => {
    const g = vr.newGame(0);
    expect(g.caller).toBe(1);
    put('vr', { g, seats: people.slice(0, 4) });
    const { on, move } = table('vr', 4);
    const host = await on(0);
    for (const round of ['jacks', 'foo', null]) move(1, { k: 'move', m: { k: 'call', round } });
    await settle(host);
    expect(state<{ g: vr.Game }>('vr').g.phase).toBe('call');
    expect(text(host)).toContain('Tom picks the next round');
  });
});

describe('a card picked for a swap stays picked while the others swap', () => {
  const picked = (p: Phone) => p.box.querySelectorAll('.picked').map((b) => b.getAttribute('aria-label'));

  it('in Kemp’s', async () => {
    const hands = [[c(2), c(3), c(4), c(5)], [c(6), c(7), c(8), c(9)], [c(2, 'hearts'), c(3, 'hearts'), c(4, 'hearts'), c(5, 'hearts')], [c(6, 'hearts'), c(7, 'hearts'), c(8, 'hearts'), c(9, 'hearts')]];
    put('kemps', { seats: people.slice(0, 4), dealer: 0, deck: [], discard: [], hands, middle: [c(10), c(11), c(12), c(13)], passed: [false, false, false, false], score: [0, 0], phase: 'play', last: null, round: 1 });
    const { on, move } = table('kemps', 4);
    await on(0);
    const guest = await on(1);
    press(guest, /^6/);
    expect(picked(guest)).toHaveLength(1);
    move(2, { k: 'swap', mine: c(2, 'hearts'), theirs: c(10) });
    await settle(guest);
    expect(picked(guest)).toHaveLength(1);
    press(guest, /^J/);
    await settle(guest);
    expect(state<{ hands: Card[][] }>('kemps').hands[1]).toEqual([c(11), c(7), c(8), c(9)]);
    // A card that is gone from the middle can't stay picked.
    press(guest, /^Q/);
    move(2, { k: 'swap', mine: c(3, 'hearts'), theirs: c(12) });
    await settle(guest);
    press(guest, /^7/);
    await settle(guest);
    expect(state<{ hands: Card[][] }>('kemps').hands[1]).toEqual([c(11), c(7), c(8), c(9)]);
  });

  it('in Six Stack', async () => {
    const piles = [0, 1].map((s) => Array.from({ length: 6 }, (_, p) => [2, 3, 4, 5].map((v) => c(v + (p % 3) * 4, s ? 'hearts' : p < 3 ? 'spades' : 'clubs'))));
    put('six', { seats: people.slice(0, 2), piles, held: [0, 0], middle: [c(2, 'diamonds'), c(3, 'diamonds'), c(4, 'diamonds'), c(5, 'diamonds')], phase: 'play', ready: [true, true], winner: null });
    const { on, move } = table('six', 2);
    const host = await on(0);
    press(host, /^5/); // the middle one comes first on the screen
    const mid = () => host.box.querySelectorAll('.six-mid').filter((b) => b.classList.contains('on')).length;
    expect(mid()).toBe(1);
    move(1, { k: 'swap', mine: c(2, 'hearts'), theirs: c(2, 'diamonds') });
    await settle(host);
    expect(mid()).toBe(1);
  });
});

it('Kemp’s: whoever watches has no partner', async () => {
  put('kemps', { seats: people.slice(0, 4), dealer: 0, deck: [], discard: [], hands: [2, 3, 4, 5].map((v) => [c(v), c(v, 'hearts'), c(v + 4), c(v + 4, 'hearts')]), middle: [c(10), c(11), c(12), c(13)], passed: [false, false, false, false], score: [0, 0], phase: 'play', last: null, round: 1 });
  const { on } = table('kemps', 5);
  expect(text(await on(0))).toContain('Partner');
  expect(text(await on(4))).not.toContain('Partner');
});

it('Spoons: Next round is the last thing on the screen, where the start button was, not in the message', async () => {
  put('spn', { ...spn.newGame(people.slice(0, 4), 'letters'), phase: 'round', loser: 1, letters: [0, 1, 0, 0] });
  const { on } = table('spn', 4);
  const host = await on(0);
  // Only the last thing on a game's screen stands on the start button's line (.sticky-action, styles/global.css).
  expect((host.box.querySelector('.spn')!.childNodes.at(-1) as FakeNode).getAttribute('class')).toBe('sticky-action');
  expect(host.box.querySelector('.spn-result')!.querySelector('button')).toBeNull();
  press(host, 'Next round');
  await settle(host);
  expect(state<spn.Game>('spn').phase).toBe('play');
  expect(text(await on(2))).not.toContain('Next round');
});

it('Cross Out: a damaged move from a guest does not take the host’s table down', async () => {
  save('xo:shared', { code: 'TEST', state: xo.newGame({ numbers: 36, tiles: 9 }, people.slice(0, 2), () => 0) });
  const { on, move } = table('xo', 2);
  const host = await on(0);
  const errors: unknown[] = [];
  const caught = (e: unknown) => void errors.push(e);
  process.on('uncaughtException', caught);
  for (const a of [undefined, null, 5, { k: 'zzz' }, { k: 'cross' }]) move(1, a);
  await settle(host);
  process.off('uncaughtException', caught);
  expect(errors).toEqual([]);
  expect(text(host)).toContain('Call a number');
});

describe('the end: every phone reports the same winner, and nobody after a tie or a team’s win', () => {
  const seats = (n: number) => people.slice(0, n);
  const tide = (totals: number[]): lt.Game => ({ ...lt.newGame(3), phase: 'game-over', closer: 0, totals, scored: { points: [1, 2, 3], doubled: false } });
  const four = (v: number) => (['spades', 'hearts', 'clubs', 'diamonds'] as const).map((s) => c(v, s));
  const cases: [string, keyof typeof screens, number, () => unknown, string | null, RegExp, RegExp][] = [
    ['King’s Corner', 'kc', 3, () => ({ ...kc.newGame(seats(3)), winner: 1 }), 'm1', /Tom wins/, /You win/],
    ['Elevens', 'el', 3, () => ({ ...el.newGame(seats(3)), winners: [1] }), 'm1', /Tom wins/, /You win/],
    ['Elevens, a tie', 'el', 3, () => ({ ...el.newGame(seats(3)), winners: [1, 2] }), null, /Tom, Mia win/, /You, Mia win|Tom, Mia win/],
    ['21', 'bj', 3, () => ({ ...bj.newGame(seats(3)), turn: -1, winners: [1], champions: [1], wins: [2, 5, 1] }), 'm1', /Tom wins the game/, /You win the game/],
    ['21, a tie', 'bj', 3, () => ({ ...bj.newGame(seats(3)), turn: -1, winners: [1, 2], champions: [1, 2], wins: [2, 5, 5] }), null, /Tom, Mia win the game/, /win the game/],
    ['Gin', 'gin', 3, () => ({ ...gin.newGame(seats(3)), winner: 1, melds: [four(3), four(4).slice(1)] }), 'm1', /Tom wins|Tom has gin/, /You win|You have gin/],
    ['Six Stack', 'six', 2, () => ({ ...six.newGame(seats(2)), phase: 'over', winner: 1 }), 'm1', /Tom wins/, /You win/],
    ['Spoons, elimination', 'spn', 5, () => ({ ...spn.newGame(seats(5), 'out'), phase: 'over', winner: 1, loser: 0, out: [true, false, true, true, true] }), 'm1', /Tom wins/, /You win/],
    ['Spoons, letters', 'spn', 5, () => ({ ...spn.newGame(seats(5), 'letters'), phase: 'over', loser: 1, letters: [1, 6, 2, 0, 3] }), null, /Tom/, /You/],
    ['Kemp’s', 'kemps', 4, () => ({ ...kemps.newGame(seats(4)), phase: 'over', score: [1, 4], last: { by: 1, kind: 'kemps', on: 3, right: true, cards: four(3) } }), null, /Tom & Ben win/, /Your team wins/],
    ['4er', 'vr', 4, () => ({ g: { ...vr.newGame(0), phase: 'over', scores: [9, 1, 5, 7] }, seats: seats(4) }), 'm1', /Tom wins/, /You win/],
    ['4er, a tie', 'vr', 4, () => ({ g: { ...vr.newGame(0), phase: 'over', scores: [9, 1, 1, 7] }, seats: seats(4) }), null, /Tom & Mia win(?!s)/, /You win/],
    ['Low Tide', 'lt', 3, () => ({ g: tide([90, 12, 103]), seats: seats(3) }), 'm1', /Tom wins/, /You win/],
    ['Low Tide, a tie', 'lt', 3, () => ({ g: tide([103, 12, 12]), seats: seats(3) }), null, /Tom & Mia win(?!s)/, /You & Mia win(?!s)/],
    ['Cross Out', 'xo', 3, () => ({ ...xo.newGame({ numbers: 36, tiles: 9 }, seats(3), () => 0), winners: ['m1'] }), 'm1', /Tom wins/, /Tom wins/],
    ['Cross Out, a tie', 'xo', 3, () => ({ ...xo.newGame({ numbers: 36, tiles: 9 }, seats(3), () => 0), winners: ['m1', 'm2'] }), null, /Tom & Mia win(?!s)/, /Tom & Mia win(?!s)/],
  ];
  it.each(cases)('%s', async (_, game, n, over, winner, host, own) => {
    if (game === 'xo') save('xo:shared', { code: 'TEST', state: over() });
    else put(game, over());
    const { on } = table(game, n + 1);
    const phones = [await on(0), await on(1), await on(n)];
    await settle(phones[0]);
    expect(text(phones[0])).toMatch(host);
    expect(text(phones[1])).toMatch(own);
    expect(text(phones[2])).toMatch(host);
    expect(ended.length).toBeGreaterThanOrEqual(3);
    expect(ended.every((e) => e.end)).toBe(true);
    expect([...new Set(ended.map((e) => e.winner ?? null))]).toEqual([winner]);
    // Only the host deals again.
    expect(phones.map((p) => !!button(p, /Play again|New game|New board/))).toEqual([true, false, false]);
  });
});

describe('every one of these games, dealt from its own menu', () => {
  const sizes = { kc: 3, el: 3, bj: 3, gin: 3, six: 2, spn: 5, kemps: 4, vr: 4, xo: 3, lt: 3 } as const;
  const bad = [undefined, null, 5, 'x', [], {}, { k: 'zzz' }, { k: 'play' }, { k: 'play', card: null, take: null }, { k: 'play', card: c(9), pile: 'length' }, { k: 'move' }, { k: 'move', m: null }, { k: 'move', m: { k: 'play' } }, { k: 'swap' }, { k: 'swap', mine: null, theirs: null }, { k: 'hold', pile: 'length' }, { k: 'pass', card: {} }, { k: 'steal' }, { k: 'draw', from: 'hands' }, { k: 'cross' }, { k: 'circle' }, { k: 'call' }, { k: 'start' }, { k: 'again' }, { k: 'next' }];
  for (const game of Object.keys(sizes) as (keyof typeof sizes)[])
    it(`${game}: shown on the guests, still there after a reload, unmoved by damaged messages`, async () => {
      const { on, move } = table(game, sizes[game]);
      const host = await on(0);
      const guest = await on(1);
      fire(buttons(host).find((b) => b.classList.contains('big-btn-xl') && !b.hasAttribute('disabled'))!, 'click');
      await settle(host);
      await host.wait(4000);
      await settle(host);
      const before = [host, guest].map(text);
      expect(before[1]).toContain('Lena');
      for (const a of bad) if (!(game === 'kemps' && (a as { k?: string } | null)?.k === 'pass')) move(1, a);
      await settle(host);
      expect([host, guest].map(text)).toEqual(before);
      await guest.close();
      const back = await on(1);
      await back.wait(4000);
      await settle(back);
      expect(text(back)).toBe(before[1]);
      await host.close();
      const again = await on(0);
      await again.wait(4000);
      expect(text(again)).toBe(before[0]);
      expect(text(back)).toBe(before[1]);
    });
});

it('Low Tide: the host counts a round and deals the next one; the others wait, and nobody sees a hidden card', async () => {
  const g = lt.newGame(3);
  // Tom ended the round; Mia has the last turn and one card left to turn.
  const open = (n: number, last = true) => Array.from({ length: 12 }, (_, i) => ({ n, up: i < 11 || last }));
  put('lt', { seats: people.slice(0, 3), g: { ...g, phase: 'turn', turn: 2, closer: 0, beaches: [open(1), open(2), open(3, false)].map((b) => b.map((s, i) => ({ ...s, n: s.n + (i % 2) }))) } });
  const { on } = table('lt', 3);
  const [host, , mia] = [await on(0), await on(1), await on(2)];
  expect(button(mia, 'Card 12, face down').textContent).toBe('');
  press(mia, 'Card 12, face down');
  await settle(host);
  expect(state<{ g: lt.Game }>('lt').g.phase).toBe('round-over');
  await host.wait(2500);
  await settle(mia);
  for (const p of [host, mia]) expect(text(p)).toContain('The count');
  expect(button(mia, 'Next round')).toBeUndefined();
  press(host, 'Next round');
  await settle(host);
  expect(state<{ g: lt.Game }>('lt').g).toMatchObject({ phase: 'peek', round: 2, starter: 0 });
  await settle(mia);
  expect(text(mia)).toContain('Turn over two of your cards');
});

it('Who am I?: a name from everyone, then all of them but the own one on each phone, until it is guessed', async () => {
  const { on } = table('who', 3);
  const phones = [await on(0), await on(1), await on(2)];
  const [host, tom, mia] = phones;
  const all = async () => {
    for (const p of phones) await settle(p);
  };
  press(host, 'Start the game');
  await all();
  // Ring: who writes for whom is drawn, so each phone writes its target's number.
  const { writesFor } = state<Who>('who');
  const figure = (i: number) => `Figure ${i}`;
  const note = (p: Phone, name: string) => {
    const field = p.box.querySelector('input') as FakeNode;
    const key = Object.keys(field).find((k) => k.startsWith('__reactProps$'))!;
    act(() => (field as unknown as Record<string, { onChange: (e: unknown) => void }>)[key].onChange({ target: { value: name } }));
  };
  for (const i of [1, 2]) {
    expect(text(phones[i])).toContain(`Who is ${names[writesFor[i]]}?`);
    expect(button(phones[i], 'Done').hasAttribute('disabled')).toBe(true);
    note(phones[i], figure(writesFor[i]));
    press(phones[i], 'Done');
    await all();
    expect(button(phones[i], 'Waiting for the others…').hasAttribute('disabled')).toBe(true);
  }
  // Not yet: one is still writing.
  for (const p of phones) expect(text(p)).not.toContain('Figure');
  note(host, figure(writesFor[0]));
  press(host, 'Done');
  await all();
  phones.forEach((p, i) => [0, 1, 2].forEach((k) => (k === i ? expect(text(p)).not.toContain(figure(k)) : expect(text(p)).toContain(figure(k)))));

  // Only the host can end it for all. Asked first, and "Cancel" keeps the name hidden.
  expect(button(tom, 'Show all names')).toBeUndefined();
  press(tom, 'I guessed it');
  /** The question's own buttons, first the red one: one says the same as the button that asks. */
  const answer = (yes: boolean) => fire((document.body as unknown as FakeNode).querySelectorAll('.os-alert-btn')[yes ? 0 : 1], 'click');
  answer(false);
  await all();
  expect(text(tom)).not.toContain(figure(1));
  press(tom, 'I guessed it');
  answer(true);
  await all();
  expect(text(tom)).toContain(figure(1));
  expect(text(mia)).not.toContain(figure(2));
  press(host, 'Show all names');
  answer(true);
  await all();
  for (const p of phones) [0, 1, 2].forEach((k) => expect(text(p)).toContain(figure(k)));
  expect(ended.filter((e) => e.game === 'who-am-i' && e.end && !e.winner).length).toBeGreaterThanOrEqual(3);
  expect(button(mia, 'Play again')).toBeUndefined();
  press(host, 'Play again');
  await all();
  for (const p of phones) expect(text(p)).not.toContain('Figure');
});
