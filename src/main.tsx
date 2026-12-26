import '@fontsource-variable/archivo';
import '@fontsource-variable/big-shoulders-display';
import '@fontsource-variable/roboto';
import './styles/global.css';
import './styles/pop.css';
import './styles/story.css';
import './styles/apple.css';
import './styles/material.css';
import './styles/premium.css';
import './styles/shot.css';
import './styles/newgames.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { watchAppHeight } from './lib/appHeight';
import { watchFolds } from './lib/fold';
import { watchKeyboard } from './lib/keyboard';
import { watchCosmetics } from './premium/cosmetics';
import { watchBoxes } from './lib/boxes';
import { watchTyping } from './lib/forgetTyping';
import { isNative, onNative, toNative, watchScreens } from './lib/native';
import { cloudOn, cloudUserId, syncEntitlements } from './net/cloud';
import { linker } from './premium/serverSync';
import { restoreTesterPremium } from './premium/tester';
import { BOOT_GROUND, SPLASH_MS, fadeBoot } from './lib/launch';
import { coverTop } from './lib/themeColor';
import { watchForUpdates } from './lib/update';
import { wakeAudio } from './lib/fx';
import { watchRipples } from './lib/ripple';
import { installRadioKeys } from './lib/radioKeys';
import ErrorBoundary from './components/ErrorBoundary';
import { RoomProvider } from './net/RoomProvider';
import { AppProvider } from './state/AppState';
import { watchBackupSync } from './net/backupSync';
import { applyPending } from './net/accountSync';
import { watchPresence } from './net/social';
import { loadRewards } from './progress/season';
import { loadShopItems } from './economy/shop';
import { forgetSetups } from './lib/storage';

// How far start-up got, for the failure screen in index.html (it shows this with the error).
const stage = (s: string) => ((window as { __bootStage?: string }).__bootStage = s);
stage('script');

// A game left running when the app was closed is over: opening the app again starts every game fresh.
forgetSetups();

// Pinch zoom works everywhere (accessibility) except on a game being played: there two players
// tap at once (Speed, Rat Screw…), and two fingers must not zoom the table. Safari has its own
// gesture events for that; the two-finger move listener only listens while two fingers are down,
// since a listener that may stop touch moves makes the phone wait for the app before every scroll.
const onTable = (e: Event) => e.target instanceof Element && !!e.target.closest('.play-screen');
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => onTable(e) && e.preventDefault(), { passive: false });
}
const noPinch = (e: TouchEvent) => {
  if (e.touches.length > 1 && e.cancelable) e.preventDefault();
};
document.addEventListener(
  'touchstart',
  (e) => {
    if (e.touches.length > 1 && onTable(e)) document.addEventListener('touchmove', noPinch, { passive: false });
  },
  { passive: true },
);
const fingersUp = (e: TouchEvent) => {
  if (e.touches.length < 2) document.removeEventListener('touchmove', noPinch);
};
document.addEventListener('touchend', fingersUp, { passive: true });
// The sound woken by every tap (see wakeAudio): before the tap's own handler plays anything.
document.addEventListener('touchend', wakeAudio, { passive: true, capture: true });
document.addEventListener('mousedown', wakeAudio, { passive: true, capture: true });
document.addEventListener('touchcancel', fingersUp, { passive: true });

/**
 * Wait for the two fonts before the first picture (they're on their way already, see
 * vite.config.ts): drawn first in a stand-in font, every headline would jump a moment later.
 * Never longer than a second, though: on a slow first visit the app shows up anyway.
 */
function fontsReady() {
  if (!document.fonts?.load) return Promise.resolve();
  const fonts = Promise.all([document.fonts.load('1em "Big Shoulders Display Variable"'), document.fonts.load('1em "Archivo Variable"')]);
  return Promise.race([fonts, new Promise((done) => window.setTimeout(done, 1000))]).catch(() => {});
}

// While the start-up screen shows, the strip under the clock stays its dark (the home screen
// underneath already lays its wallpaper's colour there); it goes along as the screen fades.
if (document.getElementById('boot')) coverTop(BOOT_GROUND);

// The window's real height for the CSS (an iPhone home-screen app gets 100dvh wrong).
watchAppHeight();
watchKeyboard();
watchFolds();
watchCosmetics();

// The game tables' sizes for the CSS (instead of container queries, see lib/boxes.ts): watching
// before the first render, so the first picture has them.
watchBoxes();
// No "Undo Typing" when the phone is shaken (lib/forgetTyping.ts).
watchTyping();

// Android's touch ripple on the app's buttons (lib/ripple.ts).
watchRipples();
installRadioKeys();
// Cloud Sync: the backup kept up to date on the way to the background, when turned on (net/backupSync.ts).
// An account's changes from its other phones, put in place before anything is on screen (net/accountSync.ts).
try {
  applyPending();
} catch {
  // Storage full or blocked: the app starts with what it has; sync tries again later.
}
watchBackupSync();
// "Active now" for friends, once this phone has joined (net/social.ts).
watchPresence();
// Season Pass rewards claimed earlier, owned again (progress/season.ts).
loadRewards();
loadShopItems();

void fontsReady().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      {/* Even a crash outside a screen (in what holds the room or the settings) shows a way out
          instead of a dark page with nothing to press. */}
      <ErrorBoundary>
        <AppProvider>
          <RoomProvider>
            <App />
          </RoomProvider>
        </AppProvider>
      </ErrorBoundary>
    </StrictMode>,
  );
  stage('mounted');
  // The store app keeps its splash screen up until the first screen is drawn.
  if (isNative) requestAnimationFrame(() => requestAnimationFrame(() => toNative({ type: 'ready' })));
  requestAnimationFrame(() => requestAnimationFrame(hideBoot));
});

/**
 * The start-up screen (index.html): the turning die stays as long as a game's splash (from when it
 * first showed), then fades into the app. The store app has had its own splash: it goes at once.
 */
function hideBoot() {
  const boot = document.getElementById('boot');
  if (!boot) return;
  const shown = (window as { __bootAt?: number }).__bootAt ?? 0;
  const wait = isNative ? 0 : Math.max(0, SPLASH_MS - (performance.now() - shown));
  window.setTimeout(() => fadeBoot(boot), wait);
}

restoreTesterPremium(); // TEMPORARY: see premium/tester.ts
// The store app brings its own copy of the app (and its updates come through the store).
if (isNative) watchScreens();
// Store purchases reach the server under this phone's backend user (premium/serverSync.ts).
if (isNative && cloudOn) onNative(linker({ userId: cloudUserId, send: toNative, sync: syncEntitlements }));
else if (!isNative && import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
  watchForUpdates();
}
