import type { Context, ComponentType } from 'react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fire, phone as stored, show, type FakeNode } from '../testDom';
import { save } from '../lib/storage';
import type { Card } from '../lib/cards';
import { CAPS } from '../net/protocol';
import { AppProvider } from '../state/AppState';

/* The host's phone and the guests' phones at one table: each runs the game's real screen, the
 * messages between them go over a pretend room (in order, 5 ms late, as plain data). */
vi.mock('../net/RoomProvider', async () => {
  const { createContext, useContext } = await import('react');
  const Room = createContext({});
  return { Room, useRoom: () => useContext(Room) };
});
const { Room } = (await import('../net/RoomProvider')) as unknown as { Room: Context<unknown> };
const screens = {
  hose: (await import('./hose-runter/HoseRunter')).default,
  speed: (await import('./speed/Speed')).default,
  palace: (await import('./palace/Palace')).default,
  president: (await import('./president/President')).default,
  fool: (await import('./arschloch/Arschloch')).default,
  ers: (await import('./rat-screw/RatScrew')).default,
  clash: (await import('./color-clash/ColorClash')).default,
  ftd: (await import('./fuck-the-dealer/FuckTheDealer')).default,
  spellbound: (await import('./fantasy/Fantasy')).default,
} satisfies Record<string, ComponentType>;

type Ear = (data: unknown, from: string) => void;
type Phone = Awaited<ReturnType<typeof show>>;
const names = ['Lena', 'Tom', 'Mia'];
const seats = names.map((name, i) => ({ id: `m${i}`, name, avatar: '🙂', color: '#d33' }));
const open: Phone[] = [];

function table(game: keyof typeof screens) {
  const members = seats.map((s, i) => ({ ...s, host: i === 0, online: true, caps: CAPS }));
  const ears = new Map<string, Set<Ear>>();
  const sent: { to: string; data: Record<string, any> }[] = [];
  const send = (to: string, from: string, data: unknown) => {
    const text = JSON.stringify(data);
    sent.push({ to, data: JSON.parse(text) });
    setTimeout(() => act(() => [...(ears.get(to) ?? [])].forEach((hear) => hear(JSON.parse(text), from))), 5);
    return true;
  };
  const Game = screens[game];
  /** Opens the game on phone `i` (0: the host's). */
  const on = async (i: number) => {
    const me = seats[i].id;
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
    await p.wait(20);
    return p;
  };
  return { on, sent, send };
}
const text = (p: Phone) => p.box.textContent;
const buttons = (p: Phone) => p.box.querySelectorAll('button');
const button = (p: Phone, label: RegExp) => buttons(p).find((b) => label.test(`${b.textContent}|${b.getAttribute('aria-label') ?? ''}`)) as FakeNode;
const press = (p: Phone, label: RegExp) => fire(button(p, label), 'click');
const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });

// Spellbound asks for the page's colour, which the pretend browser doesn't have.
Object.assign(document.documentElement.style, { getPropertyValue: () => '' });

beforeEach(() => {
  stored.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(async () => {
  for (const p of open.splice(0)) await p.close();
  vi.useRealTimers();
});

describe('Speed in a room', () => {
  const hand = [c(2), c(3), c(4), c(5), c(6)];
  const speed = (over: object, top: number) => ({
    code: 'TEST',
    match: {
      seats: seats.slice(0, 2), count: 0,
      game: { sides: [{ pile: [c(9), c(8)], hand }, { pile: [c(7)], hand: hand.map((x) => c(x.value, 'hearts')) }], stacks: [[c(2, 'clubs')], [c(3, 'clubs')]], middle: [[c(top, 'diamonds')], [c(top, 'clubs')]], phase: 'play', ready: [true, true], winner: null, ...over },
    },
  });

  it('a guest is told that nobody can play only when it is so', async () => {
    // Nothing goes on a 9 but the host’s 8.
    save('speed:match', speed({ sides: [{ pile: [], hand: [c(8), c(2)] }, { pile: [], hand: [c(4)] }] }, 9));
    const { on } = table('speed');
    await on(0);
    const [guest, watcher] = [await on(1), await on(2)];
    expect(text(guest)).not.toContain('Nobody can play');
    expect(text(watcher)).not.toContain('Nobody can play');
  });

  it('a guest is told so also when a Queen lies in the middle', async () => {
    save('speed:match', speed({ sides: [{ pile: [], hand: [c(4)] }, { pile: [], hand: [c(5)] }] }, 12));
    const { on } = table('speed');
    await on(0);
    expect(text(await on(1))).toContain('Nobody can play');
  });

  it('the other player keeps their cards on screen while a guest’s own move is on its way', async () => {
    save('speed:match', speed({}, 7));
    const { on } = table('speed');
    await on(0);
    const guest = await on(1);
    const theirs = () => guest.box.querySelector('.sp-opp-hand')!.children.length;
    expect(theirs()).toBe(5);
    const mine = guest.box.querySelectorAll('button').filter((b) => b.getAttribute('aria-label') === 'Play this card');
    fire(mine.at(-1)!, 'pointerdown');
    expect(guest.box.querySelectorAll('button').filter((b) => b.getAttribute('aria-label') === 'Play this card')).toHaveLength(4);
    expect(theirs()).toBe(5);
  });

  it('a damaged move from a guest does not take the host’s table down', async () => {
    save('speed:match', speed({}, 7));
    const { on, send } = table('speed');
    const host = await on(0);
    for (const act of [undefined, null, { t: 'play' }, { t: 'play', card: null }]) send('m0', 'm1', { g: 'sp', type: 'act', act, n: 1 });
    await host.wait(20);
    expect(text(host)).toContain('Tom');
  });

  it('the next game shows at once, also right after a guest’s last move', async () => {
    save('speed:match', { ...speed({ sides: [{ pile: [], hand: [c(4)] }, { pile: [], hand: [c(8)] }] }, 7) });
    const { on } = table('speed');
    const host = await on(0);
    const guest = await on(1);
    fire(button(guest, /Play this card/), 'pointerdown');
    await host.wait(20);
    expect(text(guest)).toContain('You win');
    press(host, /Play again/);
    await host.wait(20);
    expect(text(guest)).not.toContain('You win');
  });
});

it('F*ck the Dealer: a damaged move from the deck phone does not take the table down', async () => {
  const { newGame } = await import('./fuck-the-dealer/logic');
  save('ftd:session', { code: 'TEST', session: { seats, game: newGame(3, 0), deckId: 'm1' } });
  const { on, send } = table('ftd');
  const host = await on(0);
  for (const act of [undefined, null, { t: 'guess' }, { t: 'guess', value: {} }]) send('m0', 'm1', { g: 'ftd', type: 'act', act });
  await host.wait(20);
  expect(text(host)).toContain('Which card?');
});

it('F*ck the Dealer: before the game no guest is told that their phone is the deck', async () => {
  const { on } = table('ftd');
  await on(0);
  for (const guest of [await on(1), await on(2)]) {
    expect(text(guest)).toContain('Waiting for Lena');
    expect(text(guest)).not.toContain('deck');
  }
});

it('Hose runter: an unknown move from a guest does not end the game', async () => {
  const { newGame } = await import('./hose-runter/logic');
  save('hose-runter:game', { code: 'TEST', state: newGame(seats) });
  const { on, send } = table('hose');
  const host = await on(0);
  const before = text(host);
  send('m0', 'm1', { g: 'hr', type: 'action', action: { type: 'zzz' }, n: 1 });
  await host.wait(20);
  expect(text(host)).toBe(before);
});

it('Palace: a double tap on “Risk it” risks one card', async () => {
  const side = (hand: Card[]) => ({ hand, up: [null, null, null], down: [c(5, 'clubs'), null, null], ready: true });
  const game = { phase: 'play', sides: [side([c(9)]), side([c(4), c(6), c(8)])], stock: [c(2), c(13), c(12)], pile: [], burned: [], need: { kind: 'any' }, top: null, dealer: 0, turn: 1, again: false, log: [], winner: null };
  save('palace:match', { code: 'TEST', match: { game, seats: seats.slice(0, 2), tableless: true } });
  const { on } = table('palace');
  const host = await on(0);
  const guest = await on(1);
  press(guest, /Risk it/);
  press(guest, /Risk it/);
  await host.wait(30);
  expect(text(guest)).toContain('Stock: 2');
});

describe('Spellbound: the end', () => {
  const end = async (scores: number[], teams = false) => {
    const { newGame, CLASSIC_SPELL } = await import('./fantasy/logic');
    const four = [...seats, { id: 'm3', name: 'Ben', avatar: '🙂', color: '#d33' }].slice(0, scores.length);
    const g = { ...newGame(scores.length, true, undefined, teams ? { ...CLASSIC_SPELL, rounds: 3, teams } : undefined), phase: 'over', scores };
    save('spell:hosted', { code: 'TEST', box: { s: { g, seats: four }, v: 1 } });
    return (await table('spellbound').on(0)).box.querySelector('h2')!.textContent;
  };
  it('names the winner', async () => expect(await end([10, 40, 20])).toBe('Tom wins'));
  it('names nobody when the best are level', async () => expect(await end([40, 10, 40])).toBe('It’s a tie'));
  it('names the team that wins', async () => expect(await end([10, 40, 10, 40], true)).toBe('Team B wins'));
  it('names no team when both are level', async () => expect(await end([40, 40, 40, 40], true)).toBe('It’s a tie'));
});

it('President: whoever passed stays shown as passed for the whole trick', async () => {
  const { newGame, pass, play } = await import('./president/logic');
  let g = newGame(3);
  g = { ...g, hands: [[c(7), c(13)], [c(8), c(9)], [c(10), c(12)]], turn: 0 };
  g = play(pass(play(g, 0, [c(7)]), 1), 2, [c(10)]);
  expect(g.passed).toEqual([1]);
  save('pres:hosted', { code: 'TEST', box: { s: { g, seats }, v: 1 } });
  const host = await table('president').on(0);
  expect(host.box.querySelectorAll('.as-seat').filter((s) => s.classList.contains('passed')).map((s) => s.textContent)).toEqual([expect.stringContaining('Tom')]);
});

it('President: the cards on the table lie still when someone passes', async () => {
  const { newGame, play } = await import('./president/logic');
  const g = newGame(3);
  save('pres:hosted', { code: 'TEST', box: { s: { g: play({ ...g, hands: [[c(7), c(13)], [c(8), c(9)], [c(10), c(12)]], turn: 0 }, 0, [c(7)]), seats }, v: 1 } });
  const { on } = table('president');
  const host = await on(0);
  const guest = await on(1);
  // The same element as before: a new one would come flying in again.
  const lying = host.box.querySelector('.as-trick');
  press(guest, /Pass/);
  await host.wait(50);
  expect(host.box.querySelectorAll('.as-seat').some((s) => s.classList.contains('passed'))).toBe(true);
  expect(host.box.querySelector('.as-trick') === lying).toBe(true);
});

describe('every card game for a room, with three phones', () => {
  for (const game of Object.keys(screens) as (keyof typeof screens)[])
    it(`${game}: dealt on the host, shown on the guests, still there after either phone reloads`, async () => {
      const { on } = table(game);
      const host = await on(0);
      const [tom, mia] = [await on(1), await on(2)];
      const start = buttons(host).find((b) => b.classList.contains('big-btn-xl') && !b.hasAttribute('disabled'))!;
      fire(start, 'click');
      await host.wait(50);
      await host.wait(4000);
      const before = [host, tom, mia].map(text);
      await tom.close();
      const back = await on(1);
      await back.wait(4000);
      expect(text(back)).toBe(before[1]);
      await host.close();
      const again = await on(0);
      await again.wait(4000);
      expect(text(again)).toBe(before[0]);
      expect(text(mia)).toBe(before[2]);
    });
});
