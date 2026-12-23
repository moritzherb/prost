import { beforeEach, describe, expect, it, vi } from 'vitest';
import { phone, show } from '../testDom';

/* A room game's state on one phone (useShared, useHosted); the test plays the other side of the room. */
type Listener = (d: unknown, from: string | null) => void;
const world = vi.hoisted(() => ({ room: {} as Record<string, unknown>, hear: new Set<unknown>(), sent: [] as [string | null, Record<string, unknown>][] }));
vi.mock('./RoomProvider', () => ({ useRoom: () => world.room }));

const { useShared } = await import('./shared');
const { useHosted } = await import('./hosted');

const say = (d: unknown, from: string | null) => world.hear.forEach((l) => (l as Listener)(d, from));
const enter = (role: 'host' | 'guest') => {
  world.hear.clear();
  world.sent = [];
  const members = [{ id: 'host', host: true, online: true }, { id: 'ana', host: false, online: true }, { id: 'ben', host: false, online: true }];
  const onGame = (l: Listener) => (world.hear.add(l), () => void world.hear.delete(l));
  world.room = { role, status: 'open', code: 'KX7Q', myId: role === 'host' ? 'host' : 'ana', members, onGame, sendTo: (to: string, d: Record<string, unknown>) => void world.sent.push([to, d]), sendToHost: (d: Record<string, unknown>) => (world.sent.push([null, d]), true) };
};
const last = (to: string | null, type: string) => world.sent.filter(([t, d]) => t === to && d.type === type).at(-1)![1];

type S = { log: string[] };
type Shared = ReturnType<typeof useShared<S>>;
let shared: Shared;
const SharedGame = () => {
  shared = useShared<S>('t', { log: [] });
  return null;
};
type Act = { deal: true } | { say: string };
let hosted: { act: (a: Act) => void; view: unknown };
const game = {
  apply: (s: string[] | null, a: Act, from: string, host: boolean) => ('deal' in a ? (host ? [] : null) : s && [...s, `${from}: ${a.say}`]),
  viewFor: (s: string[] | null) => s,
};
const HostedGame = () => {
  hosted = useHosted<string[], Act, string[] | null>('h', game);
  return null;
};

beforeEach(() => {
  vi.useFakeTimers();
  phone.clear();
});

describe('a guest of a shared game', () => {
  it('that has moved follows the host again after the host’s app restarted', async () => {
    enter('guest');
    const app = await show(<SharedGame />);
    say({ g: 't', type: 'state', s: { log: [] }, v: 0, ack: 0, e: 'run-1' }, null);
    shared.set({ log: ['ana'] });
    await app.wait(0);
    const move = last(null, 'set');
    say({ g: 't', type: 'state', s: { log: ['ana'] }, v: 1, ack: move.n, e: 'run-1' }, null);
    // The restarted host has the game back, but not whose moves it had confirmed.
    say({ g: 't', type: 'state', s: { log: ['ana', 'ben'] }, v: 2, ack: 0, e: 'run-2' }, null);
    await app.wait(0);
    expect(shared.state.log).toEqual(['ana', 'ben']);
    await app.close();
  });

  it('keeps showing its own move while the host has not heard it', async () => {
    enter('guest');
    const app = await show(<SharedGame />);
    say({ g: 't', type: 'state', s: { log: [] }, v: 0, ack: 0, e: 'run-1' }, null);
    shared.set({ log: ['ana'] });
    await app.wait(0);
    say({ g: 't', type: 'state', s: { log: ['ben'] }, v: 1, ack: 0, e: 'run-1' }, null);
    await app.wait(0);
    expect(shared.state.log).toEqual(['ana']);
    await app.close();
  });
});

describe('the host of a shared game', () => {
  it('does not take a second quick move built on a first one it turned down', async () => {
    enter('host');
    const app = await show(<SharedGame />);
    const set = (from: string, s: S, base: number, n: number, on?: number) => say({ g: 't', type: 'set', s, base, n, ...(on ? { on } : {}) }, from);
    set('ben', { log: ['ben'] }, 0, 1);
    // Both made before Ben's move reached this phone: the second one's base is its own unconfirmed state.
    set('ana', { log: ['ana'] }, 0, 1);
    set('ana', { log: ['ana', 'ana'] }, 1, 2, 1);
    await app.wait(0);
    expect(shared.state.log).toEqual(['ben']);
    // From the state it was sent since: taken.
    set('ana', { log: ['ben', 'ana'] }, 1, 3);
    await app.wait(0);
    expect(shared.state.log).toEqual(['ben', 'ana']);
    await app.close();
  });

  it('takes a move once, also when its app restarted before its answer went out', async () => {
    enter('host');
    let app = await show(<SharedGame />);
    const move = { g: 't', type: 'set', s: { log: ['ana'] }, base: 0, n: 5 };
    say(move, 'ana');
    await app.wait(0);
    await app.close();
    enter('host');
    app = await show(<SharedGame />);
    // Said again, and (someone recorded it) once more on a table that has the same number again.
    say({ ...move, s: { log: ['ana', 'again'] }, base: 1 }, 'ana');
    await app.wait(0);
    expect(shared.state.log).toEqual(['ana']);
    expect(last('ana', 'state').ack).toBe(5);
    await app.close();
  });

  it('takes a second quick move on top of a first one it took', async () => {
    enter('host');
    const app = await show(<SharedGame />);
    say({ g: 't', type: 'set', s: { log: ['ana'] }, base: 0, n: 1 }, 'ana');
    say({ g: 't', type: 'set', s: { log: ['ana', 'ana'] }, base: 1, n: 2, on: 1 }, 'ana');
    await app.wait(0);
    expect(shared.state.log).toEqual(['ana', 'ana']);
    await app.close();
  });
});

describe('the next shared game', () => {
  it('leaves out a move meant for the last one', async () => {
    enter('host');
    let app = await show(<SharedGame />);
    // The host's screen says which game it is with every state.
    say({ g: 't', type: 'sync' }, 'ana');
    const first = last('ana', 'state');
    await app.close();
    phone.clear(); // ended for everyone
    enter('host');
    app = await show(<SharedGame />);
    say({ g: 't', type: 'set', s: { log: ['late'] }, base: 0, n: 1, r: first.r }, 'ana');
    await app.wait(0);
    expect(shared.state.log).toEqual([]);
    say({ g: 't', type: 'set', s: { log: ['now'] }, base: 0, n: 2, r: last('ana', 'state').r }, 'ana');
    await app.wait(0);
    expect(shared.state.log).toEqual(['now']);
    await app.close();
  });
});

describe('a hosted game', () => {
  it('leaves an action meant for the last game out of the next one', async () => {
    enter('host');
    let app = await show(<HostedGame />);
    hosted.act({ deal: true });
    await app.wait(0);
    const first = last('ana', 'view');
    await app.close();
    phone.clear(); // ended for everyone
    enter('host');
    app = await show(<HostedGame />);
    hosted.act({ deal: true });
    await app.wait(0);
    say({ g: 'h', type: 'act', a: { say: 'late' }, n: 1, r: first.r }, 'ana');
    await app.wait(0);
    expect(hosted.view).toEqual([]);
    // Told that it was heard, so the phone stops sending it.
    expect(last('ana', 'view').ack).toBe(1);
    say({ g: 'h', type: 'act', a: { say: 'now' }, n: 2, r: last('ana', 'view').r }, 'ana');
    await app.wait(0);
    expect(hosted.view).toEqual(['ana: now']);
    await app.close();
  });

  it('still takes an action made before the host’s app restarted in the same game', async () => {
    enter('host');
    let app = await show(<HostedGame />);
    hosted.act({ deal: true });
    await app.wait(0);
    const { r } = last('ana', 'view');
    await app.close();
    enter('host');
    app = await show(<HostedGame />);
    say({ g: 'h', type: 'act', a: { say: 'waited' }, n: 1, r }, 'ana');
    await app.wait(0);
    expect(hosted.view).toEqual(['ana: waited']);
    await app.close();
  });

  it('takes an action once, also when the host’s app restarted before its answer went out', async () => {
    enter('host');
    let app = await show(<HostedGame />);
    hosted.act({ deal: true });
    await app.wait(0);
    const { r } = last('ana', 'view');
    const action = { g: 'h', type: 'act', a: { say: 'once' }, n: 5, r };
    say(action, 'ana');
    await app.wait(0);
    await app.close();
    enter('host');
    app = await show(<HostedGame />);
    say(action, 'ana');
    await app.wait(0);
    expect(hosted.view).toEqual(['ana: once']);
    expect(last('ana', 'view').ack).toBe(5);
    await app.close();
  });

  it('a guest says which game its action is for', async () => {
    enter('guest');
    const app = await show(<HostedGame />);
    say({ g: 'h', type: 'view', view: [], v: 1, e: 'x', r: 'game-1' }, null);
    await app.wait(0);
    hosted.act({ say: 'hi' });
    await app.wait(0);
    expect(last(null, 'act').r).toBe('game-1');
    await app.close();
  });
});
