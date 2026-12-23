import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/* One line to Supabase Realtime with the real library, on a page and a socket played by the test. */
const heard = new Map<string, Set<() => void>>();
const sockets: FakeSocket[] = [];
class FakeSocket {
  readyState = 0;
  bufferedAmount = 0;
  onopen: (() => void) | null = null;
  onclose: ((e: object) => void) | null = null;
  constructor() {
    sockets.push(this);
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.();
    }, 10);
  }
  send() {}
  /** Closed, by this side or (as phones do while the app is away) by the system. */
  close() {
    this.readyState = 3;
    this.onclose?.({ code: 1006 });
  }
}
const page = (type: string) => heard.get(type)?.forEach((fn) => fn());

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  heard.clear();
  sockets.length = 0;
  vi.stubEnv('VITE_SUPABASE_URL', 'https://rooms.test');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public');
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('document', { visibilityState: 'visible' });
  vi.stubGlobal('window', {
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: number) => clearTimeout(id),
    setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
    clearInterval: (id: number) => clearInterval(id),
    addEventListener: (type: string, fn: () => void) => void (heard.get(type) ?? heard.set(type, new Set()).get(type)!).add(fn),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('a line whose socket died while the app was away is given up, not opened again behind the relay’s back', async () => {
  const { RealtimeBus } = await import('./realtime');
  const bus = new RealtimeBus();
  const closed = vi.fn();
  bus.onClose = closed;
  await vi.advanceTimersByTimeAsync(200);
  expect(bus.ready).toBe(true);
  sockets[0].close();
  page('visibilitychange');
  await vi.advanceTimersByTimeAsync(5000);
  expect(closed).toHaveBeenCalledTimes(1);
  expect(sockets).toHaveLength(1);
  // The next line is the relay's to open, and nothing of this one is left on the page.
  expect([...heard.values()].reduce((n, s) => n + s.size, 0)).toBe(0);
});

it('knocks at the other phone’s inbox, also while its dead socket still counts as being in the channel of the two', async () => {
  const posts: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    posts.push(`${url} ${init.body}`);
    return new Response('{}', { status: 202 });
  });
  // The server lets us in everywhere, and says somebody else is there too: the other phone's old socket.
  const sent: string[] = [];
  vi.spyOn(FakeSocket.prototype, 'send').mockImplementation(function (this: FakeSocket & { onmessage?: (e: object) => void }, ...args: unknown[]) {
    const m = JSON.parse(args[0] as string);
    sent.push(args[0] as string);
    if (m.event !== 'phx_join') return;
    const say = (event: string, payload: object, ref: string | null) => this.onmessage?.({ data: JSON.stringify({ topic: m.topic, event, payload, ref, join_ref: m.join_ref }) });
    setTimeout(() => {
      say('phx_reply', { status: 'ok', response: { postgres_changes: [] } }, m.ref);
      say('presence_state', { old: { metas: [{ phx_ref: '1' }] } }, null);
    }, 5);
  });
  const { RealtimeBus } = await import('./realtime');
  const bus = new RealtimeBus();
  await vi.advanceTimersByTimeAsync(200);
  bus.subscribe('r/ana/in');
  bus.publish('r/host/in', JSON.stringify({ c: '1', f: 'ana', k: 'hi' }));
  await vi.advanceTimersByTimeAsync(200);
  expect(posts).toHaveLength(1);
  // Everything else goes through the channel of the two.
  bus.publish('r/host/in', JSON.stringify({ c: '1', f: 'ana', k: 'd', d: 'move' }));
  await vi.advanceTimersByTimeAsync(200);
  expect(posts).toHaveLength(1);
  expect(sent.filter((s) => s.includes('move'))).toHaveLength(1);
  // The host's app has a new socket and is in no such channel yet: it can only hear its inbox.
  bus.publish('r/host/in', JSON.stringify({ c: '2', f: 'ana', k: 'hi' }));
  bus.publish('r/host/in', JSON.stringify({ c: '2', f: 'ana', k: 'd', d: 'hello' }));
  await vi.advanceTimersByTimeAsync(200);
  expect(posts).toHaveLength(3);
  bus.close();
});
