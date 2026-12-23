import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// One phone of a room as the server and the other phones see it; the other phones are played by the test.
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SEAT = uuid(500);
const calls: { fn: string; args: Record<string, unknown> }[] = [];
let fails: Record<string, string> = {};
let openMs = 0;
let next = 0;
const server = {
  rpc: async (fn: string, args: Record<string, unknown>) => {
    // Counted when they get to the server.
    if (fn === 'session_open' && openMs) await new Promise((r) => setTimeout(r, openMs));
    calls.push({ fn, args });
    if (fails[fn]) return { data: null, error: { code: fails[fn] } };
    return { data: fn === 'session_open' ? uuid(++next) : fn === 'session_seat' ? SEAT : null, error: null };
  },
};
vi.mock('../net/cloud', () => ({ CloudError: class extends Error {}, cloudOn: true, alreadySignedIn: async () => server, signedIn: async () => server }));

const store = new Map<string, string>();
const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
type M = Record<string, unknown>;
let sent: { to: string | null; m: M }[] = [];
let others: string[] = [];

const names = () => calls.map((c) => c.fn);
const of = (type: string) => sent.filter((s) => s.m.type === type);
const lib = async () => ({ ...(await import('./sessions')), ...(await import('./roomSession')) });
/** This phone opens a game in a room; `hear`: a message from another phone. */
async function enter(host: boolean, game = 'gin') {
  const s = await lib();
  s.setRoomLink({ host, code: 'ABCD', game, me: host ? 'ana' : 'ben', others: () => others, send: (to, m) => void sent.push({ to, m: structuredClone(m) as M }) });
  return { ...s, hear: (m: M, from: string | null = host ? 'ben' : null) => s.roomMessage({ g: 'session', ...m }, from, (id) => s.joinRoomGame(game, id)) };
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const finish = () => calls.filter((c) => c.fn === 'session_finish').map((c) => c.args);

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  store.clear();
  calls.length = 0;
  sent = [];
  others = ['ben'];
  fails = {};
  openMs = 0;
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('sessionStorage', storage);
});
afterEach(() => vi.useRealTimers());

describe('the host', () => {
  it('opens one room session, starts it once the phones are in, and reports the winner by seat code', async () => {
    const h = await enter(true);
    h.startGame('gin');
    await wait(0);
    expect(calls).toEqual([{ fn: 'session_open', args: { p_game: 'gin', p_room: true } }]);
    const { id } = of('offer')[0].m as { id: string };
    expect(of('offer')[0]).toEqual({ to: 'ben', m: { g: 'session', type: 'offer', id, game: 'gin' } });
    h.hear({ type: 'in', id, seat: uuid(9) });
    await wait(0);
    expect(names()).toEqual(['session_open', 'session_seat', 'session_begin']);
    expect(of('go')).toEqual([{ to: 'ben', m: { g: 'session', type: 'go', id, seats: { ben: uuid(9), ana: SEAT } } }]);
    await h.finishGame('gin', false, true, 'ben');
    expect(finish()).toEqual([{ p_session: id, p_completed: true, p_winner: uuid(9), p_solved: false }]);
    // The next game's session opens when that game starts, not on the end screen.
    await wait(60_000);
    expect(names().filter((n) => n === 'session_open')).toHaveLength(1);
  });

  it('starts without a phone that never answers, and says "go" again to one that asks again', async () => {
    others = ['ben', 'cem'];
    const h = await enter(true);
    h.startGame('gin');
    await wait(0);
    const { id } = of('offer')[0].m as { id: string };
    h.hear({ type: 'in', id, seat: null });
    await wait(4000);
    expect(of('offer').filter((s) => s.to === 'cem').length).toBeGreaterThan(2);
    expect(of('offer').filter((s) => s.to === 'ben')).toHaveLength(1);
    expect(names()).not.toContain('session_begin');
    await wait(5000);
    expect(names()).toContain('session_begin');
    expect(of('go')).toHaveLength(1);
    h.hear({ type: 'in', id, seat: null });
    expect(of('go')).toHaveLength(2);
    // It joined on the server in time but was heard late: everyone gets its seat.
    h.hear({ type: 'in', id, seat: uuid(8) }, 'cem');
    expect(of('go').slice(2).map((s) => s.to).sort()).toEqual(['ben', 'cem']);
  });

  it.each([
    ['nobody else can share one', () => void (others = []), ['session_open']],
    ['nobody joins', () => {}, ['session_open', 'session_open']],
    ['the server refuses the start', () => void (fails = { session_begin: 'P0002' }), ['session_open', 'session_seat', 'session_begin', 'session_open']],
  ])('plays a session of its own when %s', async (why, set, want) => {
    set();
    const h = await enter(true);
    h.startGame('gin');
    await wait(0);
    if (why.startsWith('the server')) h.hear({ type: 'in', id: of('offer')[0].m.id, seat: null });
    await wait(9000);
    expect(names()).toEqual(want);
    expect(calls.at(-1)!.args).toEqual({ p_game: 'gin', p_room: false });
  });

  it('goes on with the same session after a reload, and forgets it once the game is ended', async () => {
    const h = await enter(true);
    h.startGame('gin');
    await wait(0);
    const { id } = of('offer')[0].m as { id: string };
    h.hear({ type: 'in', id, seat: uuid(9) });
    await wait(0);
    vi.resetModules();
    calls.length = 0;
    const again = await enter(true);
    again.startGame('gin');
    await wait(0);
    expect(calls).toEqual([]);
    await again.finishGame('gin', false, true, 'ben');
    expect(finish()[0]).toMatchObject({ p_session: id, p_winner: uuid(9) });
    expect(store.get('prost:room-session')).toBeUndefined();
  });

  it('ignores a made-up answer: another session, a guest of nobody, a seat that is no code', async () => {
    const h = await enter(true);
    h.startGame('gin');
    await wait(0);
    const { id } = of('offer')[0].m as { id: string };
    h.hear({ type: 'in', id: uuid(777), seat: null });
    h.hear({ type: 'in', id, seat: null }, null);
    h.hear({ type: 'in', id, seat: 'x' });
    await wait(0);
    expect(names()).toEqual(['session_open']);
  });
});

describe('a guest', () => {
  it('has a session of its own at once and moves to the room’s when the host offers it', async () => {
    const g = await enter(false);
    g.startGame('gin');
    await wait(0);
    expect(calls[0].args).toEqual({ p_game: 'gin', p_room: false });
    g.hear({ type: 'offer', id: uuid(70), game: 'gin' });
    await wait(0);
    expect(names()).toEqual(['session_open', 'session_join', 'session_seat']);
    expect(of('in')).toEqual([{ to: null, m: { g: 'session', type: 'in', id: uuid(70), seat: SEAT } }]);
    // The same offer again, and the screen saying again that it plays: nothing starts over.
    g.hear({ type: 'offer', id: uuid(70), game: 'gin' });
    g.startGame('gin');
    g.hear({ type: 'go', id: uuid(70), seats: { ana: uuid(1), ben: SEAT } });
    await g.finishGame('gin', false, true, 'ana');
    expect(names()).toEqual(['session_open', 'session_join', 'session_seat', 'session_finish']);
    expect(finish()).toEqual([{ p_session: uuid(70), p_completed: true, p_winner: uuid(1), p_solved: false }]);
  });

  it('joins the room’s session only after its own has got to the server (opening one gives up every other seat)', async () => {
    openMs = 400;
    const g = await enter(false);
    g.startGame('gin');
    await wait(100);
    g.hear({ type: 'offer', id: uuid(70), game: 'gin' });
    await wait(2000);
    expect(names()).toEqual(['session_open', 'session_join', 'session_seat']);
  });

  it('sends its last game’s report before it joins the next one (joining closes open seats)', async () => {
    const g = await enter(false);
    g.startGame('gin');
    await wait(0);
    fails = { session_finish: 'network' };
    await g.finishGame('gin');
    fails = {};
    calls.length = 0;
    g.hear({ type: 'offer', id: uuid(71), game: 'gin' });
    await wait(0);
    expect(names().slice(0, 2)).toEqual(['session_finish', 'session_join']);
  });

  it.each([
    ['the session started without it', () => void (fails = { session_join: '55000' }), 0],
    ['the host never starts', () => {}, 16_000],
  ])('goes on with a session of its own when %s', async (_why, set, ms) => {
    set();
    const g = await enter(false);
    g.hear({ type: 'offer', id: uuid(72), game: 'gin' });
    await wait(ms);
    expect(calls.at(-1)).toEqual({ fn: 'session_open', args: { p_game: 'gin', p_room: false } });
  });

  it('comes back after a reload by asking the host, and names no winner it has no code for', async () => {
    const g = await enter(false);
    g.hear({ type: 'offer', id: uuid(73), game: 'gin' });
    await wait(0);
    g.hear({ type: 'go', id: uuid(73), seats: { ana: null, ben: SEAT } });
    await wait(0);
    vi.resetModules();
    calls.length = 0;
    sent = [];
    const again = await enter(false);
    again.startGame('gin');
    await wait(0);
    expect(names()).toEqual(['session_seat']);
    again.hear({ type: 'go', id: uuid(73), seats: { ana: null, ben: SEAT } });
    await again.finishGame('gin', false, true, 'ana');
    expect(finish()).toEqual([{ p_session: uuid(73), p_completed: true, p_winner: null, p_solved: false }]);
  });

  it('takes offers only from the host and only for the game on its screen', async () => {
    const g = await enter(false);
    g.hear({ type: 'offer', id: uuid(74), game: 'gin' }, 'cem');
    g.hear({ type: 'offer', id: uuid(74), game: 'speed' });
    g.hear({ type: 'offer', id: 'x', game: 'gin' });
    await wait(0);
    expect(calls).toEqual([]);
  });
});
