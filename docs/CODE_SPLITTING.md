# Games loaded on demand (Phase 3.0)

Each game's screens now live in their own file and load when the game is about to be played.
Home, the Library, the Hub and the game info pages no longer load any game screen code.

## How it works

- `src/games/lazy.tsx` has `lazyGame(() => import('./KingsCup'))`. Every game's `index.ts` uses it for `component` and `online`. The rest of the `GameDefinition` (id, name, rules, player counts, colours) stays in the start-up script, so ids, deep links, search, the registry order and the Home rows are unchanged. A test (`src/games/lazy.test.tsx`) pins the 33 ids in their order.
- Once a game's file has loaded, its screen renders directly, with no Suspense pass, so there is no loading state.
- `GameDetail` starts loading the game when the info page opens. The room lobby (`Room.tsx`) loads the game the room is playing. Tapping Play from the info page therefore shows the game straight away. The browser check below found no loading placeholder in any of the 22 one-phone games.
- Opening a game directly (a deep link, or a reload inside a game) shows placeholders from the existing `Skeleton` pieces inside the normal game bar. They fade in late (`.skel`), so a quick load never shows them.
- If the file can't be fetched (offline and not on the phone, or a deploy in between), the game shows "The game didn't load." with Try again and Back to games, buttons at the foot like every screen. Try again fetches the file again. Any other error in a game still goes to the app's crash screen. A failed load is kept until Try again; a failed fetch ahead of time (on the info page) is forgotten, so opening the game tries again.
- The President rank names moved to `src/games/president/ranks.ts`, so the profile doesn't pull in the President screen.
- Shared code: the bundler puts code used by several games into shared files. No source module ends up in two files (checked from the source maps). No new dependencies.

## Offline (web app)

- The build lists every script and style in the page, inside an inert `<template id="offline-files">` (`offlineFiles` in `vite.config.ts`). Nothing loads from it.
- The service worker (`public/sw.js`) reads that list. When a fresh page comes in, and when a new service worker activates, it fetches every listed file the phone doesn't have yet, one at a time in the background. Offline it stops and tries again on the next start.
- Clearing out an old build keeps every file the new page lists, so game files are no longer removed after a deploy.
- The update check (`src/lib/update.ts`) already fetches every file named in the new page before it reloads onto it; it now gets the game files too.
- The list also holds the files that already loaded on demand before this change: three.js for the 3D dice and figures, and the Geo Bee map data. They now also go onto the phone after one visit, so those parts work offline too. For someone who never opens those games that is about 240 kB (gzip) more downloaded in the background than before.
- Result: after one visit online, every game opens offline, as before. Before that first visit has finished in the background, a game that was never opened needs the network; without it, the error screen with Try again shows.

## Store app (single file)

The store app's page still holds everything in one HTML file and needs no network. Loading on demand saves nothing there: in that build, `eagerGames` (`vite.config.ts`) turns each `lazyGame(() => import(...))` back into a plain import before bundling. Without it, the bundler wraps each inlined game in a lazy loader, which made the page 260 kB larger with no measurable change in start-up time. The store page is 3,791.88 kB (gzip 1,376.33 kB), against 3,789.77 kB (gzip 1,375.66 kB) before, so it has no download-size improvement. Its 2 kB difference is the new loader and its two messages.

## Measurements

Same machine, same commit apart from this change, production builds.

### Web bundle

| | Before | After |
| --- | --- | --- |
| Main script `index-*.js` | 2,029 kB (gzip 649 kB) | 623 kB (gzip 194 kB) |
| All scripts loaded at start-up (main plus the 7 files it imports: German dictionary 369 kB, shared components 84 kB, icons 31 kB and four small ones) | 2,029 kB (gzip 642 kB at `gzip -9`) | 1,118 kB (gzip 363 kB at `gzip -9`) |
| All scripts in the build | 2,835 kB in 7 files | 2,950 kB in 76 files |
| Styles | 422 kB, unchanged | 422 kB, unchanged |

The 116 kB more in total comes from splitting into 76 files (each file's imports and exports, and names that can't be shortened across files). The phone downloads it once, in the background after start-up, instead of all of it before Home.

### Home loading

Chromium, 390 × 780, fresh profile without cache, page served gzipped, median of 7 runs. "Home on screen" is the time from navigation until the app has mounted and drawn Home.

| Condition | Before | After |
| --- | --- | --- |
| 4× slower CPU and a 1.6 Mbit/s, 150 ms connection: Home on screen | 4,722 ms | 3,282 ms |
| Same: data transferred by then | 791 kB | 520 kB |
| Same: JavaScript heap | 5.5 MB | 3.8 MB |
| 4× slower CPU, no network limit: Home on screen | 497 ms | 435 ms |

These are lab numbers from one machine, not from a phone.

## Tests and checks

- Unit tests: `src/games/lazy.test.tsx` (loader, retry, error screen, registry ids and order, every screen loads, store transform for every game folder), `src/lib/serviceWorker.test.ts` (fetching missing files, offline, keeping listed files while clearing an old build), `src/lib/appBuild.test.ts` (the web page lists every script and style; the store page is still one file). `setupScreens.test.tsx` loads all games first and renders every setup screen as before.
- Browser checks on the production build: after one visit, offline, all 77 listed files fetch, and all 22 one-phone games open; no loading placeholder when a game opens from its info page (22 games); offline without the file, the error screen shows and Try again opens the game once back online; a deep link into Party opens it.
- Store page: offline after start, all 22 one-phone games open.
- The 33-game sweep (EN and DE, Free and Premium) gives the same result as in Phase 2: 22 games played on one phone, 11 room only. The one known issue is in Quiz Board in German: "Spiel beenden" names two buttons.
- Not tested: real phones and simulators; room games with several phones after this change (their screens load through the same loader and the room lobby preloads them); slow real networks.
