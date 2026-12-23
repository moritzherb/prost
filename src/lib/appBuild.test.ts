import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { build, parseAst } from 'vite';
import { describe, expect, it } from 'vitest';

/*
 * The store app's page (`npm run build:app`, vite.config.ts) is the whole app in one HTML file.
 * Build 3 of the iOS app sat on the start-up die for good: Vite's placeholder for a dynamic import's
 * dependency list (__VITE_PRELOAD__) was left in the script, and the first import() of the
 * 3D figures (run while the script starts) threw a ReferenceError before anything was drawn.
 * Build 7 stopped on a SyntaxError: a newer Vite adds a hash to the placeholder, and only its first
 * part was replaced (`void 06ac2…`). So the script is parsed here, not only searched for known text.
 */
describe('store app page', () => {
  it('is a script a phone can read, with no Vite placeholder left in it', async () => {
    const out = await build({ mode: 'app', logLevel: 'silent', build: { write: false } });
    const files = (Array.isArray(out) ? out : [out]).flatMap((o) => ('output' in o ? o.output : []));
    const page = files.find((f) => f.fileName === 'index.html');
    expect(page?.type).toBe('asset');
    const html = String((page as { source: string | Uint8Array }).source);
    expect(html).toContain('<script type="module">');
    expect(html.match(/__VITE_[A-Z_]+__/g) ?? []).toEqual([]);
    expect(() => parseAst(html.match(/<script type="module">([\s\S]*?)<\/script>/)![1])).not.toThrow();
    // The build keeps only the last of the two names, and Android's WebView knows just the plain one.
    const blurs = [...html.matchAll(/<style>[\s\S]*?<\/style>/g)].join('').split('}').filter((rule) => rule.includes('-webkit-backdrop-filter:'));
    expect(blurs.length).toBeGreaterThan(0);
    expect(blurs.filter((rule) => !/[{;]backdrop-filter:/.test(rule))).toEqual([]);
    // Still the one page: the script is inside it, no file beside it.
    expect(files.map((f) => f.fileName).sort()).toEqual(['html.d.ts', 'html.js', 'index.html']);
    // Several seconds on a busy machine: it bundles the whole app.
  }, 60_000);
});

/*
 * The web build loads each game from its own file (src/games/lazy.tsx). The page lists every script
 * and style (vite.config.ts, offlineFiles) so the service worker can put them all on the phone:
 * a file missing from the list would be a game that doesn't open offline.
 */
describe('web page', () => {
  it('lists every script and style of the build for offline use', async () => {
    const out = await build({ logLevel: 'silent', build: { write: false } });
    const files = (Array.isArray(out) ? out : [out]).flatMap((o) => ('output' in o ? o.output : []));
    const html = String((files.find((f) => f.fileName === 'index.html') as { source: string }).source);
    const listed = new Set([...html.match(/<template id="offline-files">([\s\S]*?)<\/template>/)![1].matchAll(/href="\.\/([^"]+)"/g)].map((m) => m[1]));
    const built = files.map((f) => f.fileName).filter((f) => /^assets\/[^/]+\.(js|css)$/.test(f));
    // Games are files of their own: far more than the start-up script and its styles.
    expect(built.length).toBeGreaterThan(30);
    expect(built.filter((f) => !listed.has(f))).toEqual([]);
  }, 60_000);
});

/*
 * The store app lays the page edge to edge: under the clock and the home indicator too (mobile/App.tsx
 * puts no padding of its own around the WebView on iPhones). What keeps the page's content clear of
 * them is the page's own env(safe-area-inset-*) padding, and an iPhone gives the page those only
 * with viewport-fit=cover. Without it the page would sit under the Dynamic Island.
 */
describe('edge to edge in the store app', () => {
  const html = readFileSync('index.html', 'utf8');
  const css = ['global', 'pop'].map((f) => readFileSync(`src/styles/${f}.css`, 'utf8')).join('\n');

  it('asks the phone for the whole screen', () => {
    expect(html).toMatch(/<meta name="viewport"[^>]*viewport-fit=cover/);
  });

  it('keeps screens clear of the clock and the home indicator with their own padding', () => {
    expect(css).toMatch(/\.screen \{[^}]*padding: max\(8px, env\(safe-area-inset-top\)\)[^}]*env\(safe-area-inset-bottom\)/);
  });

  it('draws the start-up screen over the whole display, under the bars too', () => {
    expect(html).toMatch(/#boot \{\s*position: fixed;\s*inset: 0;/);
  });

  it('colours the top and bottom with the page, not a band of the app: the app gets its colours from the page', () => {
    const app = readFileSync('mobile/App.tsx', 'utf8');
    expect(app).toContain("case 'bars':");
    // No colours of its own to fill the edges with.
    expect(app).not.toMatch(/#10110e|#f1ede3/i);
    expect(app).not.toContain('useColorScheme');
  });
});

/*
 * index.html's own start-up guard: a failure before the first screen shows the reason (and a way to
 * try again) instead of the turning die for ever. Run here as the page runs it, on a small stand-in
 * for the page.
 */
describe('start-up guard (index.html)', () => {
  const script = readFileSync('index.html', 'utf8').match(/<script>((?:(?!<\/script>)[\s\S])*__bootStage[\s\S]*?)<\/script>/)![1];

  function page(rootHasChildren = false) {
    const classes = new Set<string>();
    const kids: { tag: string; text?: string; onclick?: () => void }[] = [];
    /** The start-up screen's own attributes, as the page writes them. */
    const attrs = new Set([...readFileSync('index.html', 'utf8').match(/<div id="boot"([^>]*)>/)![1].matchAll(/([\w-]+)=/g)].map((m) => m[1]));
    const boot = { removeAttribute: (n: string) => attrs.delete(n), classList: { contains: (c: string) => classes.has(c), add: (c: string) => classes.add(c) }, append: (...n: never[]) => kids.push(...n) };
    const el = (tag: string) => ({ tag, setAttribute(k: string, v: string) { attrs.add(`${tag} ${k}=${v}`); }, className: '', textContent: '', append(...n: never[]) { kids.push(...n); } });
    const posted: string[] = [];
    const handlers: Record<string, (e: unknown) => void> = {};
    let timer: (() => void) | null = null;
    const seen: (() => void)[] = [];
    const frames: (() => void)[] = [];
    const win = {
      ReactNativeWebView: { postMessage: (m: string) => posted.push(m) },
      addEventListener: (t: string, f: (e: unknown) => void) => (handlers[t] = f),
    } as Record<string, unknown>;
    const ctx = {
      window: win,
      performance: { now: () => 0 },
      navigator: { language: 'en-US' },
      console: { error: () => {} },
      setTimeout: (f: () => void) => (timer = f),
      clearTimeout: () => (timer = null),
      requestAnimationFrame: (f: () => void) => frames.push(f),
      document: { hidden: false, addEventListener: (_t: string, f: () => void) => seen.push(f), getElementById: (id: string) => (id === 'boot' ? boot : { firstChild: rootHasChildren ? {} : null }), createElement: el },
    };
    runInNewContext(script, { ...ctx, window: Object.assign(win, ctx) });
    const hide = (hidden: boolean) => ((ctx.document.hidden = hidden), seen.forEach((f) => f()));
    const frame = () => frames.splice(0).forEach((f) => f());
    return { attrs, classes, kids, posted, handlers, timer: () => timer?.(), hide, frame, win };
  }

  it('shows the error and a retry instead of the spinner when the script fails early', () => {
    const p = page();
    p.handlers.error({ message: 'boom', filename: 'https://x/', lineno: 1, colno: 2 });
    expect(p.classes.has('failed')).toBe(true);
    const text = JSON.stringify(p.kids);
    expect(text).toContain('Try again');
    expect(text).toContain('stage: page');
    expect(text).toContain('boom');
    expect(JSON.parse(p.posted[0])).toMatchObject({ type: 'boot-failed', stage: 'page' });
    // "Try again" asks the store app to load the page again.
    p.kids.find((k) => k.tag === 'button')!.onclick!();
    expect(JSON.parse(p.posted[1])).toEqual({ type: 'reload' });
  });

  it('shows it for a rejected promise too, and when the screen never goes away', () => {
    const a = page();
    a.handlers.unhandledrejection({ reason: new Error('nope') });
    expect(a.classes.has('failed')).toBe(true);
    const b = page();
    b.timer();
    expect(b.classes.has('failed')).toBe(true);
    expect(JSON.stringify(b.kids)).toContain('after 10 s');
  });

  it('hides the turning die from screen readers, never the message and its button', () => {
    const p = page();
    expect([...p.attrs]).toEqual(['aria-hidden']);
    p.handlers.error({ message: 'boom' });
    expect([...p.attrs]).toEqual(['div role=alert']);
  });

  it('gives the start its 10 s anew when the app was left meanwhile: a hidden page draws nothing', () => {
    const p = page();
    p.hide(true);
    p.timer();
    expect(p.classes.has('failed')).toBe(false);
    p.hide(false);
    p.timer();
    expect(p.classes.has('failed')).toBe(true);
  });

  it('tells the store app once the turning die is drawn, so its still splash goes then', () => {
    const p = page();
    expect(p.posted).toEqual([]);
    p.frame();
    expect(p.posted).toEqual([]);
    p.frame();
    expect(p.posted.map((m) => JSON.parse(m))).toEqual([{ type: 'boot-shown' }]);
  });

  it('leaves an error after the first screen is drawn to the app itself', () => {
    const p = page(true);
    p.handlers.error({ message: 'ResizeObserver loop completed with undelivered notifications.' });
    expect(p.classes.has('failed')).toBe(false);
  });
});
