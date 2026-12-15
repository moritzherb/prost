// Tiny offline cache: party basements rarely have good Wi-Fi.
const CACHE = 'prost-v7';
/** How long a page may take from the network before the copy on the phone opens instead (ms). */
const SLOW_MS = 1000;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      // A first install comes after the first page load: fetch every file of the build now.
      .then(() => fetch('./', { cache: 'no-cache' }))
      .then((res) => (res.ok ? res.text() : ''))
      .then(warmAssets)
      .catch(() => {}),
  );
});

/** The build files a page names (its script and styles, and the list of every file, see vite.config.ts). */
const filesOf = (html) => new Set([...html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+)"/g)].map((m) => new URL(m[1], self.location.href).href));

/** Drop cached build files the current page no longer uses (each deploy brings new ones). */
function pruneOldAssets(html) {
  const used = filesOf(html);
  if (!used.size) return;
  caches.open(CACHE).then((c) =>
    // Only the page's own script and styles (fonts are loaded by the styles and rarely change).
    c.keys().then((reqs) => Promise.all(reqs.filter((r) => /\/assets\/[^/]+\.(js|css)$/.test(r.url) && !used.has(r.url)).map((r) => c.delete(r)))),
  );
}

/**
 * Fetch the build's scripts and styles the phone doesn't have yet. Each game loads its own file
 * only when it opens, so without this a game never opened online wouldn't open offline. One at a
 * time, in the background; offline it stops and tries again on the next start.
 */
async function warmAssets(html) {
  const c = await caches.open(CACHE);
  for (const url of filesOf(html)) {
    if (!/\.(js|css)$/.test(url) || (await c.match(url))) continue;
    try {
      const res = await fetch(url);
      if (res.ok) await c.put(url, res);
    } catch {
      return;
    }
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // The app's update check asks the network directly; don't cache those.
  if (request.cache === 'no-store') return;

  // Pages: network first (checked with the server, not the browser cache) so updates
  // arrive, cache as fallback when offline. A slow network (a party basement) mustn't leave the
  // screen black while the app starts: after a moment the copy on the phone opens, and the fresh
  // page still lands in the cache for next time.
  if (request.mode === 'navigate') {
    let page = null;
    const fresh = fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
      // Only a good page replaces the offline copy (never an error page).
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(request, copy));
        page = res.clone().text();
      }
      return res;
    });
    // Once the page is in, every file of its build goes onto the phone (the games load on demand).
    const warm = () => fresh.then(() => page && page.then(warmAssets)).catch(() => {});
    const offline = () => caches.match(request).then((r) => r || caches.match('./'));
    const patient = new URL(request.url).searchParams.has('build');
    // The app's reload onto a new build fetched that page beforehand (src/lib/update.ts): from the phone.
    if (patient) {
      event.respondWith(caches.match(request).then((r) => r || fresh.catch(() => offline())));
      event.waitUntil(warm());
      return;
    }
    event.respondWith(
      new Promise((resolve) => {
        let done = false;
        const answer = (res, served) => {
          if (done || !res) return;
          done = true;
          // Old build files can go once the fresh page is the one showing (not while an older copy runs).
          if (served === 'fresh' && res.ok) res.clone().text().then(pruneOldAssets, () => {});
          resolve(res);
        };
        const timer = setTimeout(() => offline().then((r) => answer(r, 'cached')), SLOW_MS);
        fresh.then(
          (res) => {
            clearTimeout(timer);
            answer(res, 'fresh');
          },
          () => {
            clearTimeout(timer);
            offline().then((r) => answer(r || Response.error(), 'cached'));
          },
        );
      }),
    );
    event.waitUntil(warm());
    return;
  }

  // Everything else (hashed JS/CSS, fonts, icons): cache first.
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(request, copy));
          }
          return res;
        }),
    ),
  );
});
