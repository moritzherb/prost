import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { load, save } from '../../lib/storage';
import { CAPS } from '../../net/protocol';
import { hostTakes } from '../../net/shared';
import { AppProvider } from '../../state/AppState';
import { phone, show } from '../../testDom';
import type { State } from './BusDriver';
import { guestMove, rebaseLay, rideMove, type BusShared, type RideOnline, type RideRun } from './online-logic';
import { answerRide, startRide } from './ride';

type Handler = (data: unknown, from: string) => void;
type Msg = { type: string; s: BusShared<State>; base: number; n: number };
const room = vi.hoisted(() => ({ value: {} as Record<string, unknown>, handlers: new Set<unknown>() }));
vi.mock('../../net/RoomProvider', () => ({ useRoom: () => room.value }));
const { default: BusDriverOnline } = await import('./BusDriverOnline');

const player = (id: string) => ({ id, name: `Player ${id}`, avatar: '🙂', color: '#ffd23f' });
const members = (ids: string[]) => ids.map((id) => ({ ...player(id), host: id === 'h', online: true, caps: CAPS }));
const main = (over: Partial<State>): State => ({
  stage: 'turn',
  risky: false,
  dealerId: 'h',
  seats: ['a', 'b', 'c', 'h'].map((id) => ({ player: player(id), hand: [], drank: 0, gave: 0 })),
  deck: [],
  round: 0,
  turn: 0,
  reveal: null,
  tied: [],
  driver: null,
  ...over,
});
const ui = () => (
  <AppProvider>
    <BusDriverOnline />
  </AppProvider>
);
const enter = (role: 'host' | 'guest', myId: string) => {
  room.value = {
    status: 'open',
    role,
    myId,
    code: 'KX7Q',
    members: members(['h', 'a', 'b', 'c']),
    onGame: (fn: Handler) => (room.handlers.add(fn), () => void room.handlers.delete(fn)),
    sendTo: vi.fn(),
    sendToHost: vi.fn(() => true),
    endGame: vi.fn(),
  };
};
const leave = (id: string) => (room.value = { ...room.value, members: (room.value.members as { id: string }[]).filter((m) => m.id !== id) });
/** The host's copy of the game. */
const kept = () => load<{ box: { s: BusShared<State> } } | null>('bd:shared', null)!.box.s;
const keep = (s: BusShared<State>) => save('bd:shared', { code: 'KX7Q', box: { v: 5, s } });

beforeEach(() => {
  phone.clear();
  room.handlers.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('Bus Driver in a room: someone leaves', () => {
  it('while their answer is judged: the next player can be answered for', async () => {
    enter('host', 'h');
    keep({ main: main({}), pyr: null, ride: null });
    const s = await show(ui());
    s.tap(/Red/);
    await s.wait(300);
    expect(kept().main!.reveal).not.toBeNull();
    leave('a');
    await s.render(ui());
    expect(s.text()).toContain('Player b');
    s.tap(/Black/);
    await s.wait(300);
    expect(kept().main!.seats[0]).toMatchObject({ player: { id: 'b' }, hand: [expect.anything()] });
    await s.close();
  });

  it('in the tiebreaker: the others play it out', async () => {
    enter('host', 'h');
    keep({ main: main({ stage: 'tiebreak', tied: ['a', 'b', 'c'].map(player) }), pyr: null, ride: null });
    const s = await show(ui());
    s.tap('Flip next card');
    await s.wait(2000);
    leave('a');
    await s.render(ui());
    for (let i = 0; i < 200 && !s.has('Continue'); i++) {
      s.tap(/Flip next card|Deal new cards/);
      await s.wait(2000);
    }
    s.tap('Continue');
    expect(['b', 'c']).toContain(kept().main!.driver?.id);
    await s.close();
  });
});

describe('Bus Driver in a room: the driver’s ride', () => {
  const drive = { road: 'classic', length: 'classic' } as const;
  const at = (run: RideRun | null): RideOnline => ({ drive, day: null, progress: null, run, stats: null });
  const run0: RideRun = { kind: 'classic', s: startRide(), decks: 0 };
  const onward = (r: RideRun): RideRun => ({ kind: 'classic', s: answerRide(r.s as ReturnType<typeof startRide>, { q: 'color', color: 'red' }, 5).state, decks: 0 });
  const driving = main({ stage: 'driver', driver: player('a') });

  it('an answer sent just as someone left the room still counts', () => {
    const base: BusShared<State> = { main: driving, pyr: null, ride: at(run0) };
    const cur: BusShared<State> = { ...base, main: { ...driving, seats: driving.seats.slice(1) } };
    const take = (next: BusShared<State>, from: string) => hostTakes({ s: cur, v: 6 }, { s: next, base: 5 }, from, new Map([[5, base]]), (n) => guestMove(cur, n, from), rebaseLay);
    const next = { ...base, ride: at(onward(run0)) };
    expect(take(next, 'a')).toEqual({ ...cur, ride: next.ride });
    // Not from anyone else, and not two cards at once.
    expect(take(next, 'b')).toBeNull();
    expect(take({ ...base, ride: at({ ...run0, s: { ...run0.s, drawn: 2 } } as RideRun) }, 'a')).toBeNull();
  });

  it('goes on from the room’s ride when answers got lost on the way', async () => {
    enter('guest', 'a');
    const sent = () => (room.value.sendToHost as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0] as Msg).filter((m) => m.type === 'set');
    const s = await show(ui());
    const tell = async (v: number, ride: RideOnline) => {
      const ack = sent().at(-1)?.n ?? 0;
      for (const fn of [...room.handlers]) (fn as Handler)({ g: 'bd', type: 'state', s: { main: driving, pyr: null, ride }, v, ack, e: 'run' }, 'h');
      await s.wait(10);
    };
    await tell(1, at(null));
    await s.wait(8000);
    const answer = async () => {
      s.tap(s.find(/Red|Higher|Inside|Yes|♥/) ? /Red|Higher|Inside|Yes|♥/ : /./);
      for (let i = 0; i < 6 && !s.has(/Red|Higher|Inside|Yes|♥/); i++) {
        await s.wait(1000);
        if (!s.has('Start over')) continue;
        s.tap('Start over');
        // Longer than a double tap: the answers come up where this button was.
        await s.wait(700);
      }
    };
    const room1 = sent().at(-1)!.s.ride!.run!;
    await answer();
    await answer();
    await answer();
    expect(sent().at(-1)!.s.ride!.run!.s.drawn).toBe(3);
    // None of the three reached the host: it still has the ride at its start, and says so.
    await tell(2, at(room1));
    await answer();
    const next = sent().at(-1)!.s.ride!.run!;
    expect(next.s.drawn).toBe(1);
    expect(rideMove(drive, room1, next)).toBe(true);
    await s.close();
  });
});
