import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * App.tsx itself, run on Node: the phone's modules are stand-ins, and React is only the hooks used
 * there (no DOM and no React Native renderer is installed). What counts is what the WebView gets,
 * and what the app does with a message, the back button and a page that starts again.
 */
const m = vi.hoisted(() => ({
  os: 'android',
  saved: {} as Record<string, string>,
  back: (() => undefined) as () => unknown,
  calls: [] as string[],
  login: async (_id: string) => {},
  /** The link that started the app, and what the phone reports later: links, in front or not. */
  url: null as string | null,
  link: (_e: { url: string }) => {},
  state: (_s: string) => {},
  splash: 0,
}));

const hooks = vi.hoisted(() => {
  type Slot = { value?: unknown; deps?: unknown[] };
  let slots: Slot[] = [];
  let at = 0;
  let effects: (() => void)[] = [];
  let queued = false;
  let draw = () => {};
  const slot = (make: () => Slot) => ((slots[at] ??= make()), slots[at++]);
  const same = (a?: unknown[], b?: unknown[]) => !!a && !!b && a.every((v, i) => Object.is(v, b[i]));
  const useMemo = (make: () => unknown, deps: unknown[]) => {
    const s = slot(() => ({}));
    if (!same(s.deps, deps)) Object.assign(s, { value: make(), deps });
    return s.value;
  };
  return {
    react: {
      useState: (init: unknown) => {
        const s = slot(() => ({ value: typeof init === 'function' ? init() : init }));
        const set = (next: unknown) => {
          s.value = typeof next === 'function' ? next(s.value) : next;
          if (!queued) queueMicrotask(() => ((queued = false), draw()));
          queued = true;
        };
        return [s.value, set];
      },
      useRef: (current: unknown) => slot(() => ({ value: { current } })).value,
      useMemo,
      useCallback: (f: unknown, deps: unknown[]) => useMemo(() => f, deps),
      useEffect: (run: () => void, deps: unknown[]) => {
        const s = slot(() => ({}));
        if (!same(s.deps, deps)) effects.push(run);
        s.deps = deps;
      },
    },
    /** Draws the component, and again after every change of its state. */
    mount(component: () => void) {
      slots = [];
      draw = () => {
        at = 0;
        effects = [];
        component();
        effects.splice(0).forEach((run) => run());
      };
      draw();
    },
  };
});

const jsx = vi.hoisted(() => (type: unknown, props: object, key?: unknown) => ({ type, props, key }));
vi.mock('react', () => hooks.react);
vi.mock('react/jsx-runtime', () => ({ jsx, jsxs: jsx }));
vi.mock('react/jsx-dev-runtime', () => ({ jsxDEV: jsx }));
vi.mock('react-native', () => ({
  AppState: { addEventListener: (_: string, f: (s: string) => void) => ((m.state = f), { remove() {} }) },
  BackHandler: { addEventListener: (_: string, f: () => unknown) => ((m.back = f), { remove() {} }), exitApp: () => void m.calls.push('exit') },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Linking: { getInitialURL: async () => m.url, addEventListener: (_: string, f: (e: { url: string }) => void) => ((m.link = f), { remove() {} }), openURL: async () => {}, openSettings: async () => {} },
  Platform: { get OS() { return m.os; }, select: () => null },
  Share: { share: async () => {} },
  StyleSheet: { create: (s: object) => s },
  View: 'View',
}));
vi.mock('react-native-webview', () => ({ WebView: 'WebView' }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'SafeAreaProvider', useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0' } } }));
vi.mock('expo-status-bar', () => ({ StatusBar: 'StatusBar' }));
vi.mock('expo-store-review', () => ({}));
vi.mock('expo-alternate-app-icons', () => ({ supportsAlternateIcons: false, getAppIconName: () => null }));
vi.mock('expo-splash-screen', () => ({ preventAutoHideAsync: async () => {}, setOptions: () => {}, hide: () => void m.splash++ }));
vi.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: async () => void m.calls.push('awake on'), deactivateKeepAwake: async () => void m.calls.push('awake off') }));
const page = vi.hoisted(() => () => ({ default: '<!doctype html><html><head><meta charset="UTF-8" /><script type="module">page()</script></head></html>' }));
vi.mock('../web/html', page);
// Not built yet (a fresh checkout), the page is known by the name App.tsx asks for.
vi.mock('./web/html', page);
vi.mock('./config', () => ({ WEB_URL: 'https://prost.test/' }));
vi.mock('./storage', () => ({ loadSaved: () => m.saved, flush: () => void m.calls.push('flush'), replaceAll: () => {}, setItem: () => {} }));
vi.mock('./ads', () => ({ startAds: async () => ({ ready: false, privacyOptions: false }) }));
vi.mock('./haptics', () => ({ playPattern: () => {} }));
vi.mock('./hubWidget', () => ({ syncHubWidget: () => {} }));
vi.mock('./nativeSignIn', () => ({ availableSignIn: async () => ({ apple: false, google: false }) }));
vi.mock('./purchases', async (real) => ({ ...(await real<object>()), revenueCatKey: 'key' }));
vi.mock('./revenuecat', () => ({
  revenueCat: () => ({
    entitlements: async () => [],
    manageUrl: async () => null,
    identify: (id: string) => m.login(id),
    buy: async (id: string) => (m.calls.push(`buy ${id}`), 'ok'),
    restore: async () => (m.calls.push('restore'), 'restored'),
  }),
}));

type Element = { type: unknown; props: Record<string, unknown>; key?: unknown };
type PageProps = {
  source: { html: string; baseUrl: string };
  injectedJavaScriptBeforeContentLoaded?: string;
  onMessage: (e: { nativeEvent: { data: string } }) => void;
  onRenderProcessGone: () => void;
};

const settle = () => new Promise((done) => setTimeout(done));

/** The app on a phone: its page's props as they are now, a message from the page, and what the page was told. */
async function start(quickAction?: string) {
  const { default: App } = await import('../App');
  const shell = (App({ quickAction }) as unknown as Element).props.children as Element;
  const told: { type: string; result?: string; path?: string }[] = [];
  let page!: Element;
  const find = (e: unknown): void => {
    if (Array.isArray(e)) return e.forEach(find);
    if (!e || typeof e !== 'object') return;
    if ((e as Element).type === 'WebView') page = e as Element;
    else find((e as Element).props?.children);
  };
  hooks.mount(() => {
    find((shell.type as (p: object) => unknown)(shell.props));
    (page.props.ref as { current: unknown }).current = { injectJavaScript: (s: string) => told.push(JSON.parse(s.slice(s.indexOf('(') + 1, s.lastIndexOf(')')))) };
  });
  await settle();
  const props = () => page.props as unknown as PageProps;
  return {
    told,
    page: props,
    key: () => page.key,
    async say(...messages: object[]) {
      for (const msg of messages) props().onMessage({ nativeEvent: { data: JSON.stringify(msg) } });
      await settle();
    },
  };
}

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
  Object.assign(m, { os: 'android', saved: {}, calls: [], login: async () => {}, url: null, splash: 0 });
});

vi.stubGlobal('__DEV__', false);

describe('the script that has to run before the page', () => {
  it('is part of the page on Android, before its own: injected, it may come after the page has started there', async () => {
    m.saved = { 'prost:players': '["Mo"]' };
    const { source, injectedJavaScriptBeforeContentLoaded } = (await start()).page();
    expect(source.html).toContain('window.__PROST_NATIVE__ = {"platform":"android"');
    expect(source.html.indexOf('window.__PROST_NATIVE__')).toBeLessThan(source.html.indexOf('page()'));
    // Once only: twice would report every change of the storage twice.
    expect(injectedJavaScriptBeforeContentLoaded).toBeUndefined();
  });

  it('is injected by the WebView on iPhones, which do it at the start of the document', async () => {
    m.os = 'ios';
    const { source, injectedJavaScriptBeforeContentLoaded } = (await start()).page();
    expect(source.html).not.toContain('__PROST_NATIVE__');
    expect(injectedJavaScriptBeforeContentLoaded).toContain('window.__PROST_NATIVE__ = {"platform":"ios"');
  });
});

describe('the WebView', () => {
  it('gets a scrolling speed on iPhones only: Android wants a number there, and a word ended the app as it started', async () => {
    m.os = 'android';
    expect((await start()).page()).toHaveProperty('decelerationRate', undefined);
    m.os = 'ios';
    expect((await start()).page()).toHaveProperty('decelerationRate', 'normal');
  });
});

describe('the splash', () => {
  it('goes with the first picture of the page, and after 4 s without one: a failed page is never hidden', async () => {
    const app = await start();
    expect(m.splash).toBe(0);
    await app.say({ type: 'boot-shown' });
    expect(m.splash).toBe(1);
    vi.useFakeTimers();
    try {
      m.splash = 0;
      void start();
      await vi.advanceTimersByTimeAsync(3999);
      expect(m.splash).toBe(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(m.splash).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('links into the app', () => {
  const routes = (app: Awaited<ReturnType<typeof start>>) => app.told.filter((t) => t.type === 'route').map((t) => t.path);

  it('that started it (a widget, a shortcut, a Quick Action) open once the page is ready, and only once', async () => {
    m.url = 'prost://hub/season';
    const app = await start();
    expect(routes(app)).toEqual([]);
    await app.say({ type: 'ready' });
    expect(routes(app)).toEqual(['/hub/season']);
    app.page().onRenderProcessGone();
    await settle();
    await app.say({ type: 'ready' });
    expect(routes(app)).toEqual(['/hub/season']);
    m.url = null;
    const quick = await start('prost://hub/coins');
    await quick.say({ type: 'ready' });
    expect(routes(quick)).toEqual(['/hub/coins']);
  });

  it('open at once in a running app, wait for a page that starts again, and are ignored when they are not ours', async () => {
    const app = await start();
    await app.say({ type: 'ready' });
    m.link({ url: 'prost://join/AB2C' });
    for (const url of ['https://prost.test/#/hub', 'prost://settings', 'prost://join/AB2C/x', 'javascript:alert(1)']) m.link({ url });
    expect(routes(app)).toEqual(['/join/AB2C']);
    app.page().onRenderProcessGone();
    m.link({ url: 'prost://hub' });
    expect(routes(app)).toHaveLength(1);
    await settle();
    await app.say({ type: 'ready' });
    expect(routes(app)).toEqual(['/join/AB2C', '/hub']);
  });
});

describe('leaving the app and coming back', () => {
  it('saves what the page stored before the phone may close it, and asks again what is owned afterwards', async () => {
    const app = await start();
    await app.say({ type: 'ready' });
    app.told.length = 0;
    m.state('background');
    await settle();
    expect(m.calls).toEqual(['flush']);
    expect(app.told).toEqual([]);
    m.state('active');
    await settle();
    expect(app.told.map((t) => t.type)).toEqual(['entitlements', 'manage']);
  });
});

describe("Android's back button", () => {
  it('leaves the app while no page can answer it (starting up, or starting failed), and is the page’s after that', async () => {
    const app = await start();
    expect(m.back()).toBe(false);
    await app.say({ type: 'ready' });
    app.told.length = 0;
    expect(m.back()).toBe(true);
    expect(app.told).toEqual([{ type: 'back' }]);
    app.page().onRenderProcessGone();
    expect(m.back()).toBe(false);
  });
});

describe('a page that starts again', () => {
  it('is a new WebView, also when the page itself asks for one ("Try again" after a failed start)', async () => {
    const app = await start();
    const first = app.key();
    await app.say({ type: 'boot-failed', reason: 'SyntaxError' });
    expect(app.key()).toBe(first);
    await app.say({ type: 'reload' });
    expect(app.key()).not.toBe(first);
  });

  it('gets what it kept for this visit back, so it returns to its room: a new WebView has an empty sessionStorage', async () => {
    const app = await start();
    const room = JSON.stringify({ role: 'host', code: 'AB2C' });
    await app.say({ type: 'ready' }, { type: 'session', key: 'prost:room', value: room }, { type: 'session', key: 'prost:room-keys', value: 'x' }, { type: 'session', key: 'prost:room-keys', value: null });
    expect(app.page().source.html).not.toContain('AB2C');
    app.page().onRenderProcessGone();
    await settle();
    expect(app.page().source.html).toContain(JSON.stringify({ 'prost:room': room }));
  });

  it('lets the screen sleep again: the game that kept it awake is gone', async () => {
    const app = await start();
    await app.say({ type: 'ready' }, { type: 'awake', on: true });
    app.page().onRenderProcessGone();
    await settle();
    expect(m.calls).toEqual(['awake on', 'awake off']);
  });
});

describe('buying after the user changed', () => {
  it('buys nothing for the user before when the new one could not be signed in to the store', async () => {
    const app = await start();
    await app.say({ type: 'ready' }, { type: 'identity', userId: A });
    m.login = async () => Promise.reject(new Error('offline'));
    await app.say({ type: 'identity', userId: B });
    await app.say({ type: 'buy', product: 'coins_500' }, { type: 'restore' });
    expect(m.calls).toEqual([]);
    expect(app.told.filter((t) => t.type === 'purchase').map((t) => t.result)).toEqual(['error', 'error']);
    // Signed in at the next try: it works again.
    m.login = async () => {};
    await app.say({ type: 'identity', userId: B }, { type: 'buy', product: 'coins_500' });
    expect(m.calls).toEqual(['buy coins_500']);
  });
});

describe('messages from the page', () => {
  it('that are unknown or malformed change nothing and stop nothing', async () => {
    const app = await start();
    await app.say({ type: 'ready' });
    app.told.length = 0;
    const types = ['haptic', 'awake', 'share', 'open', 'bars', 'store', 'store-all', 'session', 'icon', 'buy', 'identity', 'rewarded', 'sign-in', 'boot-failed', 'screen', 'nothing', 'constructor'];
    for (const data of ['', 'null', '1', '[]', '{', '{"type":1}']) app.page().onMessage({ nativeEvent: { data } });
    for (const type of types.filter((t) => !['awake', 'share', 'icon'].includes(t))) await app.say({ type }, { type, pattern: {}, url: 5, dark: 'yes', key: 5, items: 'x', product: 5, userId: 'x', ticket: 'x', provider: 'x', name: 5 });
    expect(m.calls).toEqual([]);
    expect(app.told).toEqual([]);
  });
});
