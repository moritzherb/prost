import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

/*
 * public/sw.js, run as the phone runs it, on a stand-in for the browser's cache. Games load their
 * own files on demand (src/games/lazy.tsx); the page lists them all (vite.config.ts, offlineFiles),
 * and the service worker must fetch them for offline use and keep them when it clears old builds.
 */
const BASE = 'https://prost.example/app/';

function worker(cached: string[], online = true) {
  const store = new Map<string, unknown>(cached.map((u) => [u, { ok: true }]));
  const fetched: string[] = [];
  const cache = {
    match: async (u: string) => store.get(u),
    put: async (u: string, r: unknown) => void store.set(u, r),
    keys: async () => [...store.keys()].map((url) => ({ url })),
    delete: async (r: { url: string }) => store.delete(r.url),
  };
  const ctx: Record<string, unknown> = {
    self: { location: { href: `${BASE}sw.js` }, addEventListener: () => {}, skipWaiting: () => {}, clients: { claim: async () => {} } },
    caches: { open: async () => cache, keys: async () => [], delete: async () => true, match: async () => undefined },
    fetch: async (u: string) => {
      if (!online) throw new TypeError('offline');
      fetched.push(u);
      return { ok: true };
    },
    URL,
    Set,
    Promise,
  };
  runInNewContext(readFileSync('public/sw.js', 'utf8'), ctx);
  return { ctx, store, fetched };
}

const page = [
  '<script type="module" crossorigin src="./assets/index-new.js"></script>',
  '<link rel="stylesheet" crossorigin href="./assets/index-new.css">',
  '<link rel="preload" as="font" href="./assets/archivo-latin.woff2">',
  '<template id="offline-files"><link href="./assets/KingsCup-a.js"><link href="./assets/Party-b.js"><link href="./assets/index-new.js"></template>',
].join('\n');
const at = (f: string) => `${BASE}assets/${f}`;
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('service worker', () => {
  it('fetches every script and style of the build that is not on the phone yet, games included', async () => {
    const { ctx, store, fetched } = worker([at('index-new.js')]);
    await (ctx.warmAssets as (html: string) => Promise<void>)(page);
    expect(fetched.sort()).toEqual([at('KingsCup-a.js'), at('Party-b.js'), at('index-new.css')]);
    expect(store.has(at('Party-b.js'))).toBe(true);
  });

  it('offline it stops without an error and tries again another time', async () => {
    const { ctx, fetched } = worker([], false);
    await expect((ctx.warmAssets as (html: string) => Promise<void>)(page)).resolves.toBeUndefined();
    expect(fetched).toEqual([]);
  });

  it('clears out an old build but keeps every file the page lists, games included', async () => {
    const { ctx, store } = worker([at('index-old.js'), at('KingsCup-old.js'), at('index-new.js'), at('KingsCup-a.js'), at('Party-b.js'), at('archivo-latin.woff2')]);
    (ctx.pruneOldAssets as (html: string) => void)(page);
    await flush();
    await flush();
    expect([...store.keys()].sort()).toEqual([at('KingsCup-a.js'), at('Party-b.js'), at('archivo-latin.woff2'), at('index-new.js')]);
  });
});
