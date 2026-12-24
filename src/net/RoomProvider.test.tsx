import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fire, phone, show, type FakeNode } from '../testDom';

/*
 * The room on one phone, with the relay and the other phones played by the test: which link opens,
 * what is said on it and when. Without WebCrypto here, so the phones talk the old way, in the clear
 * (sealing itself: seal.test.ts).
 */
class Events {
  handlers: Record<string, ((x?: unknown) => void)[]> = {};
  on(type: string, fn: (x?: unknown) => void) {
    (this.handlers[type] ??= []).push(fn);
  }
  emit(type: string, x?: unknown) {
    for (const fn of this.handlers[type] ?? []) fn(x);
  }
}
class FakeConn extends Events {
  open = false;
  sent: { t: string; profile?: { clientId: string } }[] = [];
  constructor(public peer: string) {
    super();
  }
  send(m: FakeConn['sent'][number]) {
    this.sent.push(m);
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }
  up() {
    this.open = true;
    this.emit('open');
  }
}
class FakePeer extends Events {
  static all: FakePeer[] = [];
  /** The host's phone is missing: every try to reach it ends a moment later, as in the relay (checkTarget). */
  static hostMissing = false;
  open = true;
  destroyed = false;
  disconnected = false;
  conns: FakeConn[] = [];
  constructor(public opts: { id?: string }) {
    super();
    FakePeer.all.push(this);
  }
  connect(id: string) {
    const c = new FakeConn(id);
    this.conns.push(c);
    if (FakePeer.hostMissing)
      setTimeout(() => {
        c.emit('close');
        this.emit('error', { type: 'peer-unavailable' });
      }, 500);
    return c;
  }
  setClaimKey() {}
  keysClaimed() {
    return [];
  }
  reconnect() {}
  destroy() {
    this.destroyed = true;
    for (const c of this.conns) c.close();
  }
}
vi.mock('./relay', async (original) => ({ ...(await original<object>()), Peer: FakePeer }));
const crew = vi.fn((_: { personId: string }[]) => {});
vi.mock('../state/AppState', async (original) => ({ ...(await original<object>()), useApp: () => ({ refreshProfiles: crew }) }));

const { RoomProvider, useRoom } = await import('./RoomProvider');
const { hash } = await import('./accountSync');
type Room = ReturnType<typeof useRoom>;
const profile = { clientId: 'ana', name: 'Ana', avatar: 'A', color: '#fff' };
const member = (id: string, host = false) => ({ id, name: id, avatar: 'A', color: '#fff', host, online: true });
let room: Room;
const Reads = () => {
  room = useRoom();
  return null;
};
const open = () =>
  show(
    <RoomProvider>
      <Reads />
    </RoomProvider>,
  );

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a.fill(7), randomUUID: () => 'an-id' });
  vi.stubGlobal('sessionStorage', localStorage);
  FakePeer.all = [];
  FakePeer.hostMissing = false;
  phone.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a guest’s join', () => {
  it('ends with a message when the host’s phone answers but never lets this one in', async () => {
    const app = await open();
    room.join('KX7Q', profile);
    await app.wait(0);
    FakePeer.all[0].emit('open');
    FakePeer.all[0].conns[0].up();
    await app.wait(20_000);
    expect(room.status).toBe('connecting');
    // The same link all the while: starting over would never get to the end of an old app's hello.
    expect(FakePeer.all[0].conns).toHaveLength(1);
    await app.wait(20_000);
    expect(room.status).toBe('error');
    expect(room.message).toContain('host’s phone');
    await app.close();
  });

  it('is open again after a lost link only once the host has answered on the new one', async () => {
    const app = await open();
    room.join('KX7Q', profile);
    await app.wait(0);
    const peer = FakePeer.all[0];
    const lobby = { t: 'lobby', code: 'KX7Q', members: [member('host', true), member('ana')], game: null };
    peer.emit('open');
    peer.conns[0].up();
    await app.wait(100);
    peer.conns[0].emit('data', lobby);
    await app.wait(100);
    expect(room.status).toBe('open');
    peer.conns[0].close();
    await app.wait(3000);
    expect(room.status).toBe('reconnecting');
    peer.conns[1].up();
    await app.wait(100);
    expect(room.status).toBe('reconnecting');
    peer.conns[1].emit('data', lobby);
    await app.wait(100);
    expect(room.status).toBe('open');
    // Long past the time a join may take: a phone in the room is not sent away.
    await app.wait(60_000);
    expect(room.status).toBe('open');
    await app.close();
  });
});

describe('a guest', () => {
  const lobby = { t: 'lobby', code: 'KX7Q', members: [member('host', true), member('ana'), member('ben')], game: null };
  const inRoom = async () => {
    const app = await open();
    room.join('KX7Q', profile);
    await app.wait(0);
    FakePeer.all[0].emit('open');
    FakePeer.all[0].conns[0].up();
    await app.wait(100);
    FakePeer.all[0].conns[0].emit('data', lobby);
    await app.wait(100);
    expect(room.status).toBe('open');
    return app;
  };

  it('says which member list it has when it asks for the current one', async () => {
    const app = await inRoom();
    await app.wait(16_000);
    expect(FakePeer.all[0].conns[0].sent.at(-1)).toEqual({ t: 'sync', have: hash(JSON.stringify(lobby)) });
    await app.close();
  });

  it('that left stays out, whatever still comes in while its goodbye goes out', async () => {
    const app = await inRoom();
    room.leave();
    await app.wait(50);
    FakePeer.all[0].conns[0].emit('data', lobby);
    await app.wait(1000);
    expect(room.status).toBe('idle');
    expect(room.members).toEqual([]);
    await app.close();
  });

  it('whose app starts again while the host is away waits for the host, as it does without a restart', async () => {
    phone.set('prost:me', JSON.stringify(profile));
    let app = await inRoom();
    await app.close();
    FakePeer.all = [];
    app = await open();
    await app.wait(0);
    const peer = FakePeer.all[0];
    peer.emit('open');
    peer.conns[0].emit('close');
    peer.emit('error', { type: 'peer-unavailable' });
    await app.wait(60_000);
    expect(room.status).toBe('reconnecting');
    peer.conns.at(-1)!.up();
    await app.wait(100);
    peer.conns.at(-1)!.emit('data', lobby);
    await app.wait(100);
    expect(room.status).toBe('open');
    await app.close();
  });

  it('that types a code nobody has is told at once', async () => {
    const app = await open();
    room.join('KX7Q', profile);
    await app.wait(0);
    FakePeer.all[0].emit('open');
    FakePeer.all[0].emit('error', { type: 'peer-unavailable' });
    await app.wait(0);
    expect(room.status).toBe('error');
    await app.close();
  });

  // The 10 minutes a phone waits for its host (GUEST_GIVE_UP_MS), approved by the owner on 2026-12-23.
  describe.each(['whose link is lost', 'whose app starts again'])('%s while the host is missing', (how) => {
    const MIN = 60_000;
    type App = Awaited<ReturnType<typeof open>>;
    const missing = async () => {
      phone.set('prost:me', JSON.stringify(profile));
      let app = await inRoom();
      FakePeer.hostMissing = true;
      if (how === 'whose link is lost') FakePeer.all[0].conns[0].close();
      else {
        await app.close();
        FakePeer.all = [];
        app = await open();
        await app.wait(0);
        FakePeer.all[0].emit('open');
      }
      await app.wait(500);
      stillIn();
      return app;
    };
    /** The room a new start of the app goes back to. */
    const kept = () => JSON.parse(phone.get('prost:room') ?? 'null');
    const stillIn = () => {
      expect(room.status).toBe('reconnecting');
      expect(room.message).toBeNull();
      expect(kept()).toEqual({ role: 'guest', code: 'KX7Q' });
    };
    const hostReturns = async (app: App) => {
      FakePeer.hostMissing = false;
      await app.wait(4000);
      const conn = FakePeer.all[0].conns.at(-1)!;
      conn.up();
      await app.wait(100);
      conn.emit('data', lobby);
      await app.wait(100);
      expect(room.status).toBe('open');
      expect(room.members.map((m) => m.id)).toEqual(['host', 'ana', 'ben']);
    };
    const onScreen = async (app: App, on: boolean) => {
      (document as { visibilityState: string }).visibilityState = on ? 'visible' : 'hidden';
      fire(document as unknown as FakeNode, 'visibilitychange');
      await app.wait(0);
    };
    afterEach(() => {
      (document as { visibilityState: string }).visibilityState = 'visible';
    });

    it('is still in the room just before the 10 minutes are over, and back in when the host returns then; the next absence has 10 minutes of its own', async () => {
      const app = await missing();
      await app.wait(10 * MIN - 10_000);
      stillIn();
      await hostReturns(app);
      FakePeer.hostMissing = true;
      FakePeer.all[0].conns.at(-1)!.close();
      await app.wait(10 * MIN - 10_000);
      stillIn();
      await hostReturns(app);
      await app.close();
    });

    it('is out of the room on this phone once they are over: no more tries, and a new start does not go back', async () => {
      const app = await missing();
      await app.wait(10 * MIN - 5000);
      stillIn();
      await app.wait(15_000);
      expect(room.status).toBe('error');
      expect(room.message).toContain('Lost the connection to the host');
      expect(kept()).toBeNull();
      const tries = FakePeer.all[0].conns.length;
      await app.wait(MIN);
      expect(FakePeer.all[0].conns).toHaveLength(tries);
      await app.close();
      FakePeer.all = [];
      const again = await open();
      await again.wait(MIN);
      expect(room.status).toBe('idle');
      expect(FakePeer.all).toEqual([]);
      await again.close();
    });

    it('loses no time while the app is not on screen, and has the full 10 minutes when it is back', async () => {
      const app = await missing();
      await app.wait(9 * MIN);
      await onScreen(app, false);
      await app.wait(60 * MIN);
      stillIn();
      await onScreen(app, true);
      await app.wait(10 * MIN - 5000);
      stillIn();
      await app.wait(15_000);
      expect(room.status).toBe('error');
      expect(kept()).toBeNull();
      await app.close();
    });

    // A clear "Leave" after one minute may come later (docs/HANDOVER.md, section 5, no. 16): an offer, never this.
    it('is not taken out after one minute: it says no goodbye and goes on trying', async () => {
      const app = await missing();
      const tries = FakePeer.all[0].conns.length;
      await app.wait(2 * MIN);
      stillIn();
      expect(FakePeer.all[0].conns.length).toBeGreaterThan(tries + 20);
      expect(FakePeer.all.flatMap((p) => p.conns.flatMap((c) => c.sent.map((m) => m.t)))).not.toContain('leave');
      await hostReturns(app);
      await app.close();
    });
  });
});

describe('the host', () => {
  it('whose app starts again without a connection keeps trying to open its room', async () => {
    phone.set('prost:me', JSON.stringify(profile));
    let app = await open();
    room.host(profile);
    await app.wait(0);
    FakePeer.all[0].emit('open');
    await app.wait(0);
    const { code } = room;
    await app.close();
    FakePeer.all = [];
    app = await open();
    await app.wait(0);
    FakePeer.all[0].emit('error', { type: 'network' });
    await app.wait(3000);
    expect(FakePeer.all).toHaveLength(2);
    FakePeer.all[1].emit('open');
    await app.wait(0);
    expect([room.status, room.code]).toEqual(['open', code]);
    await app.close();
  });

  it('sends the member list, photos and all, again only to a phone that has another one', async () => {
    const app = await open();
    room.host(profile);
    await app.wait(0);
    FakePeer.all[0].emit('open');
    const conn = new FakeConn('x');
    FakePeer.all[0].emit('connection', conn);
    conn.up();
    conn.emit('data', { t: 'hello', profile: { ...profile, clientId: 'ben' } });
    await app.wait(100);
    const lobby = conn.sent.at(-1)!;
    expect(lobby.t).toBe('lobby');
    const answers = async (ask: object) => {
      const n = conn.sent.length;
      conn.emit('data', { t: 'sync', ...ask });
      await app.wait(100);
      return conn.sent.length - n;
    };
    const have = hash(JSON.stringify(lobby));
    expect(await answers({ have })).toBe(0);
    expect(await answers({})).toBe(1); // an older app
    room.startGame('speed');
    await app.wait(100);
    expect(await answers({ have })).toBe(1);
    await app.close();
  });

  it('can open a new room right after closing one', async () => {
    const app = await open();
    room.host(profile);
    await app.wait(0);
    FakePeer.all[0].emit('open');
    await app.wait(100);
    room.leave();
    await app.wait(100);
    room.host(profile);
    await app.wait(1000);
    expect(FakePeer.all.map((p) => p.destroyed)).toEqual([true, false]);
    FakePeer.all[1].emit('open');
    await app.wait(100);
    expect(room.status).toBe('open');
    await app.close();
  });

  it('whose app started again and closes the room at once tells the phones that only come back after that', async () => {
    phone.set('prost:me', JSON.stringify(profile));
    let app = await open();
    room.host(profile);
    await app.wait(0);
    FakePeer.all[0].emit('open');
    const hello = async (peer: FakePeer) => {
      const conn = new FakeConn('x');
      peer.emit('connection', conn);
      conn.up();
      conn.emit('data', { t: 'hello', profile: { ...profile, clientId: 'ben' } });
      await app.wait(100);
      return conn.sent;
    };
    expect(await hello(FakePeer.all[0])).toEqual([expect.objectContaining({ t: 'lobby' })]);
    await app.close();
    FakePeer.all = [];
    app = await open();
    await app.wait(0);
    const [peer] = FakePeer.all;
    peer.emit('open');
    await app.wait(100);
    room.leave();
    await app.wait(8000);
    // Ben's phone had to notice first that its old link was gone.
    expect(await hello(peer)).toEqual([{ t: 'bye', reason: 'closed' }]);
    // The closed room changes nothing on the host's phone any more.
    peer.emit('open');
    peer.emit('error', { type: 'unavailable-id' });
    await app.wait(100);
    expect([room.status, room.members, FakePeer.all.length]).toEqual(['idle', [], 1]);
    await app.wait(20_000);
    expect(peer.destroyed).toBe(true);
    await app.close();
  });
});

describe('one account on two phones', () => {
  it('each phone has its own seat, also with the profile the account brought along', async () => {
    phone.set('prost:room-id', '"tablet"');
    const app = await open();
    room.host(profile);
    await app.wait(0);
    FakePeer.all[0].emit('open');
    await app.wait(100);
    expect(room.myId).toBe('tablet');
    const conn = new FakeConn('x');
    FakePeer.all[0].emit('connection', conn);
    conn.up();
    conn.emit('data', { t: 'hello', profile });
    await app.wait(100);
    expect(room.members.map((m) => m.id)).toEqual(['tablet', 'ana']);
    await app.close();
  });

  it('both are the owner in the crew, not somebody met', async () => {
    phone.set('prost:room-id', '"tablet"');
    phone.set('prost:me', JSON.stringify(profile));
    const app = await open();
    room.host(profile);
    await app.wait(0);
    FakePeer.all[0].emit('open');
    await app.wait(100);
    expect(crew.mock.lastCall![0].map((p) => p.personId)).toEqual(['ana']);
    for (const id of ['ana', 'ben']) {
      const conn = new FakeConn(id);
      FakePeer.all[0].emit('connection', conn);
      conn.up();
      conn.emit('data', { t: 'hello', profile: { ...profile, clientId: id } });
      await app.wait(100);
    }
    expect(room.members.map((m) => m.id)).toEqual(['tablet', 'ana', 'ben']);
    expect(JSON.parse(phone.get('prost:people')!).map((p: { id: string }) => p.id)).toEqual(['ben']);
    await app.close();
  });

  it('a phone gets a seat of its own when its profile came with an account, and keeps it', async () => {
    phone.set('prost:account-sync', '{"user":"u"}');
    const app = await open();
    room.host(profile);
    await app.wait(0);
    expect(room.myId).toBe('an-id');
    expect(phone.get('prost:room-id')).toBe('"an-id"');
    await app.close();
  });

  it('any other phone keeps the id its friends’ phones know it by', async () => {
    const app = await open();
    room.host(profile);
    await app.wait(0);
    expect(room.myId).toBe('ana');
    // Still so once the phone signs in.
    phone.set('prost:account-sync', '{"user":"u"}');
    room.host(profile);
    await app.wait(0);
    expect(room.myId).toBe('ana');
    await app.close();
  });
});
