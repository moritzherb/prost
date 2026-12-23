import { afterEach, describe, expect, it, vi } from 'vitest';

/** Load the modules fresh, as the page would inside the store app (or not). */
async function load(inApp: boolean) {
  vi.resetModules();
  const classes = new Set<string>();
  const listen = { addEventListener: () => {}, removeEventListener: () => {} };
  vi.stubGlobal('window', {
    __PROST_NATIVE__: inApp ? { platform: 'ios', version: '1.0.0', storeSafe: true } : undefined,
    location: { hash: '#/' },
    ...listen,
  });
  vi.stubGlobal('document', { documentElement: { classList: { add: (...c: string[]) => c.forEach((x) => classes.add(x)) } }, ...listen });
  const native = await import('./native');
  const { FIELDS } = await import('../games/party/fields');
  return { native, FIELDS, classes };
}

afterEach(() => vi.unstubAllGlobals());

describe('store app', () => {
  it('knows it is in the app and marks the page', async () => {
    const { native, classes } = await load(true);
    expect(native.isNative).toBe(true);
    expect(native.storeSafe).toBe(true);
    expect([...classes]).toEqual(['native', 'native-ios']);
  });

  it('shows no tobacco on Party fields in the app', async () => {
    const { FIELDS } = await load(true);
    const all = Object.values(FIELDS).flatMap((f) => [f.icon, f.label(0), f.label(1), f.title(0), f.text(0, 'Lena')]).join(' ');
    expect(all).not.toMatch(/\bsmoke\b|snus|tschick|cigar|tobacco/i);
    expect(FIELDS.tschick.label(0)).toBe('Box flip');
    expect(FIELDS.snus.label(0)).toBe('Tin flip');
  });

  it('shows no swearing, pants or shots in the icons', async () => {
    const { FIELDS } = await load(true);
    const { GAMES } = await import('../games/registry');
    const icons = [...GAMES.map((g) => g.emoji), ...Object.values(FIELDS).map((f) => f.icon)].join(' ');
    expect(icons).not.toMatch(/🚬|🥃|🍑|👖|🤬|💩|\bsmoke\b|\bshot\b/u);
    // Loads every game: give it time on a busy machine.
  }, 30_000);

  it('keeps the website as it is', async () => {
    const { native, FIELDS } = await load(false);
    expect(native.isNative).toBe(false);
    expect(FIELDS.tschick.icon).toBe('smoke');
    expect(FIELDS.snus.label(0)).toBe('Snus flip');
  });
});

describe('purchases from the app', () => {
  it('hands the entitlements message to the premium store', async () => {
    const { native } = await load(true);
    const { getEntitlements } = await import('../premium/store');
    window.__prostNative!({ type: 'entitlements', active: ['premium'] });
    expect([...getEntitlements()]).toEqual(['premium']);
    expect(native.isNative).toBe(true);
  });

  it('keeps the latest store products for the paywall', async () => {
    const { native } = await load(true);
    window.__prostNative!({ type: 'products', items: [{ id: 'sub', title: 'Premium', price: '€1', period: 'P1M' }] });
    expect(native.storeProducts?.[0].price).toBe('€1');
  });
});

describe('productsFrom', () => {
  it('turns anything but a list of products into null (a bad message must not break the paywall)', async () => {
    const { native } = await load(true);
    expect(native.productsFrom(undefined)).toBeNull();
    expect(native.productsFrom({})).toBeNull();
    expect(native.productsFrom([{ id: 1 }])).toEqual([]);
    const ok = { id: 'sub', title: 'Premium', price: '€1' };
    expect(native.productsFrom([ok, null, 'x'])).toEqual([ok]);
    const pack = { id: 'dice_coins_500', title: '500', price: '€0.99', coins: true };
    expect(native.productsFrom([pack, { ...pack, coins: 'yes' }])).toEqual([pack]);
  });
});

describe('links into the app', () => {
  it('opens only Hub routes from a prost:// link', async () => {
    const { native } = await load(true);
    const win = window as unknown as { __prostNative: (m: unknown) => void; location: { hash: string } };
    win.__prostNative({ type: 'route', path: '/hub/friends' });
    expect(win.location.hash).toBe('/hub/friends');
    for (const path of ['/settings', '/hub/../x', '/hub/a/b', '/join/', '/join/AB2C/x', '/join/AB2C.x', 42]) {
      win.__prostNative({ type: 'route', path });
      expect(win.location.hash).toBe('/hub/friends');
    }
    expect(native.isLinkRoute('/hub')).toBe(true);
    expect(native.isLinkRoute('/join/AB2C.ABCDEFGH23456789')).toBe(true);
  });
});

describe("Android's back button", () => {
  /** What happened, on a page that has just these on it (each named by the selector it answers to). */
  async function back(at: string, on: Record<string, object>) {
    const { native } = await load(true);
    const did: string[] = [];
    const find = (els: Record<string, object>) => ({
      querySelector: (sel: string) => {
        const name = sel.split(',').map((s) => s.trim()).find((s) => s in els);
        return name ? { click: () => did.push(name), ...find(els[name] as Record<string, object>) } : null;
      },
    });
    vi.stubGlobal('document', find(on));
    vi.stubGlobal('history', { back: () => did.push('history') });
    Object.assign(window, { ReactNativeWebView: { postMessage: (m: string) => did.push(m) } });
    native.goBack(at === 'home');
    return did;
  }
  const escape = '.top-bar .top-bar-side:not(.right) .round-btn';
  const exit = '{"type":"exit"}';

  it('leaves the screen, and the app from home (what lies over them goes first: layers.test.tsx)', async () => {
    expect(await back('game', { [escape]: {} })).toEqual([escape]);
    expect(await back('hub', {})).toEqual(['history']);
    expect(await back('home', {})).toEqual([exit]);
  });

  it('is the X of a Shot-o-Clock, never the button of the game held under it', async () => {
    const x = { '.shot-x': {} };
    for (const at of ['home', 'game']) expect(await back(at, { '.shot': x, [escape]: {} })).toEqual(['.shot-x']);
    // The question after the X: its "Back".
    expect(await back('game', { '.shot': { ...x, '.shot-ask .quiet': {} }, [escape]: {} })).toEqual(['.shot-ask .quiet']);
    // A guest waiting for the host: nothing to press.
    expect(await back('game', { '.shot-wait': {}, [escape]: {} })).toEqual([]);
  });
});
