import { afterEach, describe, expect, it, vi } from 'vitest';
import { followFade, lightIconsOn, parseColor, tone } from './themeColor';

describe('the strip under the clock', () => {
  it('reads the colours the browser gives back', () => {
    expect(parseColor('#20211c')).toEqual([32, 33, 28, 1]);
    expect(parseColor('#fff')).toEqual([255, 255, 255, 1]);
    expect(parseColor('rgba(0, 0, 0, 0.45)')).toEqual([0, 0, 0, 0.45]);
    expect(parseColor('rgb(10 10 8 / 0.6)')).toEqual([10, 10, 8, 0.6]);
    expect(parseColor('color(srgb 1 0.5 0 / 0.96)')).toEqual([255, 127.5, 0, 0.96]);
    // color-mix(in oklab …) comes back as oklab(); oklch() as written.
    const grey = parseColor('oklab(0.5 0 0)')!;
    expect(grey[0]).toBeCloseTo(grey[1], 0);
    expect(grey[3]).toBe(1);
    const white = parseColor('oklab(1 0 0 / 0.5)')!;
    expect(white.slice(0, 3).map(Math.round)).toEqual([255, 255, 255]);
    expect(white[3]).toBe(0.5);
    const orange = parseColor('oklch(0.75 0.15 55)')!;
    expect(orange[0]).toBeGreaterThan(orange[1]);
    expect(orange[1]).toBeGreaterThan(orange[2]);
    expect(parseColor('oklab(50% 0 0)')!.map(Math.round)).toEqual(grey.map(Math.round));
    expect(parseColor('nonsense(1 2 3)')).toBeNull();
  });

  it('tones a colour in OKLCH: the same colour unchanged, darker when asked', () => {
    expect(tone('#ff8a3d', 1, 1)).toBe('#ff8a3d');
    expect(tone('#6cb6ff', 1, 1)).toBe('#6cb6ff');
    const dark = parseColor(tone('#ff8a3d', 0.8))!;
    expect(dark[0]).toBeLessThan(255);
    expect(dark[1]).toBeLessThan(0x8a);
  });
});

describe('the clock and battery over the page', () => {
  it('read light on a dark colour and dark on a light one', () => {
    expect(lightIconsOn('#20211c')).toBe(true); // the start-up screen
    expect(lightIconsOn('#262624')).toBe(true); // the dark ground
    expect(lightIconsOn('#f2f2f7')).toBe(false); // the light ground
    expect(lightIconsOn('#d2fa4c')).toBe(false); // a lime splash
    expect(lightIconsOn('#6d28d9')).toBe(true); // a deep purple one
    // Something it can't read: the dark start-up look.
    expect(lightIconsOn('nonsense')).toBe(true);
  });
});

describe('what the store app is told about the edges', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** The page as the app's WebView has it, with `--bg` as given; returns what was posted to the app. */
  async function inApp(bg: string, platform = 'ios') {
    vi.resetModules();
    const posted: unknown[] = [];
    vi.stubGlobal('window', {
      __PROST_NATIVE__: { platform, version: '1.0.0', storeSafe: true },
      ReactNativeWebView: { postMessage: (m: string) => posted.push(JSON.parse(m)) },
      addEventListener: () => {},
    });
    vi.stubGlobal('document', { querySelector: () => null, querySelectorAll: () => [], documentElement: { classList: { add: () => {} } }, addEventListener: () => {} });
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => bg }));
    const theme = await import('./themeColor');
    return { theme, posted };
  }

  it('says whether the clock reads light or dark, and the ground, and only when that changes', async () => {
    const { theme, posted } = await inApp('#262624');
    theme.coverTop('#20211c');
    expect(posted).toEqual([{ type: 'bars', dark: true, ground: '#262624' }]);
    // A fade through colours that all read the same way: nothing more to say.
    theme.coverTop('#2a2b26');
    theme.coverTop('#30312b');
    expect(posted).toHaveLength(1);
    // The app's top turns light (a lime splash over a dark ground): the clock turns dark.
    theme.coverTop(null);
    const release = theme.tintTop('#d2fa4c');
    expect(posted.at(-1)).toEqual({ type: 'bars', dark: false, ground: '#262624' });
    release();
    expect(posted.at(-1)).toEqual({ type: 'bars', dark: true, ground: '#262624' });
  });

  it('leaves the page alone as a colour fades: the strip under the clock is the website’s, the app has none', async () => {
    const { theme } = await inApp('#262624');
    const asked = vi.spyOn(document, 'querySelector');
    const metas = vi.spyOn(document, 'querySelectorAll');
    const layer = theme.topLayer('#20211c');
    layer.set('#d2fa4c');
    layer.release();
    // (Setting it, and the speck that has an iPhone look again, laid the page out anew every frame.)
    expect([asked.mock.calls.length, metas.mock.calls.length]).toEqual([0, 0]);
  });

  it('goes by the ground on Android: the app paints it behind the clock there, whatever lies over the page', async () => {
    const { theme, posted } = await inApp('#f2f2f7', 'android');
    // The Hub's dim over a light home screen: a light clock was drawn on the light bar.
    const dim = theme.topLayer('rgba(12, 12, 14, 0.55)');
    dim.set('#20211c');
    expect(posted).toEqual([{ type: 'bars', dark: false, ground: '#f2f2f7' }]);
  });

  it('keeps the clock as it was while a splash passes over (no white, black, white flip)', async () => {
    const { theme, posted } = await inApp('#262624');
    theme.coverTop('#20211c');
    theme.coverTop(null);
    expect(posted.at(-1)).toEqual({ type: 'bars', dark: true, ground: '#262624' });
    const icons = theme.holdIcons();
    const splash = theme.topLayer('#d2fa4c');
    splash.set('#ffd23f');
    expect(posted.every((m) => (m as { dark: boolean }).dark)).toBe(true);
    // Let go while the light colour is still up: the clock follows the top again.
    icons();
    expect(posted.at(-1)).toEqual({ type: 'bars', dark: false, ground: '#262624' });
    splash.release();
    expect(posted.at(-1)).toEqual({ type: 'bars', dark: true, ground: '#262624' });
    // Two holds at once: the clock follows again only after both let go.
    const a = theme.holdIcons();
    const b = theme.holdIcons();
    const lime = theme.topLayer('#d2fa4c');
    a();
    a();
    expect(posted.at(-1)).toEqual({ type: 'bars', dark: true, ground: '#262624' });
    b();
    expect(posted.at(-1)).toEqual({ type: 'bars', dark: false, ground: '#262624' });
    lime.release();
  });

  it('sends the ground as #rrggbb, whatever the page writes it as, and nothing it can not read', async () => {
    const { theme, posted } = await inApp('oklab(0.97 0 0)');
    theme.coverTop('#20211c');
    expect(posted[0]).toMatchObject({ type: 'bars', dark: true, ground: expect.stringMatching(/^#[0-9a-f]{6}$/) });
    const unreadable = await inApp('not a colour');
    unreadable.theme.coverTop('#20211c');
    expect(unreadable.posted[0]).toEqual({ type: 'bars', dark: true, ground: null });
  });
});

describe('the strip following a fading dim', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('never steps back while the dim keeps going the same way (a pull let go, the close fade taking over)', () => {
    // A dim over white, black at full: the strip's red channel says how dark it is.
    const el = { o: 1, isConnected: true, getAnimations: () => [{ playState: 'running' }], addEventListener() {}, removeEventListener() {} };
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('getComputedStyle', (e: typeof el) => ({ opacity: String(e.o) }));
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(performance, 'now').mockReturnValue(0);
    const shown: number[] = [];
    const stop = followFade(el as unknown as Element, '#ffffff', '#000000', (c) => shown.push(parseColor(c)![0]));
    // Pulled down quickly, then let go: one frame at the same opacity, then the slower close fade.
    for (const [t, o] of [[16, 0.8], [32, 0.6], [48, 0.6], [64, 0.55], [80, 0.5], [96, 0.45], [112, 0.4]] as const) {
      el.o = o;
      frames.shift()!(t);
    }
    stop();
    for (let i = 1; i < shown.length; i++) expect(shown[i]).toBeGreaterThanOrEqual(shown[i - 1]);
    // And it does lead the page (the phone shows it late).
    expect(shown.at(-1)!).toBeGreaterThan(Math.round(255 * 0.6));
  });
});
