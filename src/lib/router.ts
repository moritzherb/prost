import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { buzz } from './fx';
import { endTyping } from './keyboard';
import { ground, mix, STRIP_LAG, topColor, topLayer } from './themeColor';

// Hash routing: works on any static host.
//
// The history is kept flat: the home screen, and at most one screen on top of it.
// Swiping back (or the phone's back button) therefore always lands on the home
// screen, never in an old game, and nothing ever lies ahead: there's no swiping forward (to the
// left) anywhere. All games opens with its button.
//
// A running game has nothing underneath it at all: there's no swiping back out of it by
// accident (that would just end it). The X in the corner is the way out. The screen a game is left
// for (other than home: the room, once the game is over) takes its place, so it has nothing
// underneath either; its button leads home. Home is the same: nothing underneath it, so no swiping
// at all there (only pulling down to reload).

/**
 * A real repaint (a dot nobody can see, drawn for two frames), not just a layer change: iPhones
 * show their picture of the screen during a swipe and drop it once the page paints something new.
 * Now and once more after the swipe has surely ended.
 */
function repaint() {
  const nudge = () => {
    const dot = document.createElement('i');
    dot.style.cssText = 'position:absolute;left:0;top:0;width:2px;height:2px;background:rgba(128,128,128,0.02);pointer-events:none';
    document.body.appendChild(dot);
    requestAnimationFrame(() => requestAnimationFrame(() => dot.remove()));
  };
  nudge();
  window.setTimeout(nudge, 400);
}

export interface Route {
  segments: string[];
  query: URLSearchParams;
}

function parse(hash: string): Route {
  const raw = hash.replace(/^#/, '') || '/';
  const [path, query = ''] = raw.split('?');
  return { segments: path.split('/').filter(Boolean), query: new URLSearchParams(query) };
}

/**
 * Holding the screen: the address (and the history) moves on, but the screen shown stays until the
 * hold is let go. Opening a game from home (lib/launch.ts): the new page goes into the history at
 * once, while home still shows, so the picture an iPhone keeps of the home entry is home (not the
 * splash that covers it a moment later); the page itself shows once the splash covers the screen.
 */
let held = 0;
let heldChange = false;
export function holdScreen(): () => void {
  held++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    held--;
    if (!held && heldChange) {
      heldChange = false;
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  };
}

/** Where each screen was scrolled to when it was left, for swiping back to it. */
const scrolls = new Map<string, number>();
/** The address the last of them was remembered for: useRoute has more than one user, and the first may have drawn the next screen already. */
let leftFor: string | null = null;
/** Home has more than one address ('', '#', '#/'). */
const screenKey = (hash: string) => (hash === '' || hash === '#' ? '#/' : hash);

export function useRoute(): Route {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    // What the first render showed (the address may have changed since, before this listened).
    let shown = hash;
    const onChange = () => {
      // The screen is held (see holdScreen): it shows once let go.
      if (held) {
        heldChange = true;
        return;
      }
      // The app's own steps through the history can land on the screen already shown: stay put.
      if (window.location.hash === shown) return;
      // Still the old screen on display: remember how far down it was.
      endTyping();
      if (leftFor !== window.location.hash) scrolls.set(screenKey(shown), window.scrollY);
      shown = leftFor = window.location.hash;
      // Inside a slide (see slide()): the new screen has to be on the page before this returns.
      if (sliding) flushSync(() => setHash(shown));
      else setHash(shown);
    };
    window.addEventListener('hashchange', onChange);
    onChange();
    return () => window.removeEventListener('hashchange', onChange);
    // Only once: later changes come in through the listener.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Once the new screen is in place (before it's painted): from the top, or, swiped back to a screen,
  // where it was, just like the picture the phone showed while swiping.
  const first = useRef(true);
  const last = useRef(hash);
  useLayoutEffect(() => {
    // Back up from a page inside the settings: the list where it was left, as on the phone.
    const up = hash === `#${paths.settings}` && last.current.startsWith(`${hash}/`);
    last.current = hash;
    if (first.current) {
      first.current = false;
      return;
    }
    const back = document.documentElement.classList.contains('nav-back');
    window.scrollTo(0, back || up ? (scrolls.get(screenKey(hash)) ?? 0) : 0);
    // iPhones show their picture of the screen while swiping back and drop it once the page paints
    // something new: make sure that happens.
    if (back) {
      // The picture already showed the screen as it stands: its entrance animations jump to their end
      // instead of playing again (now, before the first paint, and once more for any started a frame later).
      settleAnimations();
      requestAnimationFrame(settleAnimations);
      repaint();
    }
  }, [hash]);
  return useMemo(() => parse(hash), [hash]);
}

/** Every animation on the screen that comes to an end is put at its end (endless ones keep going). */
function settleAnimations() {
  const root = document.getElementById('root');
  if (!root || typeof document.getAnimations !== 'function') return;
  for (const a of document.getAnimations()) {
    const el = (a.effect as KeyframeEffect | null)?.target;
    if (!(el instanceof Element) || !root.contains(el) || a.effect?.getComputedTiming().endTime === Infinity) continue;
    try {
      a.finish();
    } catch {
      // (One that can't be finished just plays.)
    }
  }
}

/** Marks the history entry that sits on top of the home screen. */
const ABOVE_HOME = 'prost:above-home';
/** Home again in the top entry (after leaving a screen): nothing lies ahead of it. */
const HOME_TOP = 'prost:home-top';
/** Marks a running game (or the screen it was left for): nothing different lies behind or ahead of it. */
const GAME_ROOT = 'prost:game';
/** The same game in the entry above it (only there so that swiping forward goes nowhere new). */
const GAME_TOP = 'prost:game-top';
const isHome = (hash: string) => hash === '' || hash === '#' || hash === '#/';
const isGame = (hash: string) => /^#\/(play|online)\//.test(hash);
/** A game waiting to fill the bottom entry too, once the step back onto it has happened. */
let pendingGame: string | null = null;
/** Where to go once the step back from the top game entry onto the bottom one has happened. */
let pendingNav: string | null = null;
/** The app's own step back from the top home entry onto the bottom one: not a swipe. */
let settling = false;

/**
 * Home, like a running game, stands on the bottom entry with nothing behind it (no swiping back)
 * and only home again ahead (swiping forward goes nowhere new, and steps right back). From home
 * in the top entry: step down onto the bottom one, which is home too.
 */
function settleHome() {
  if (history.state !== HOME_TOP || !isHome(window.location.hash)) return;
  settling = true;
  history.back();
}

/**
 * Home again on top of the bottom home entry, then down onto that one. Not at once: iPhones keep a
 * picture of every entry, taken when it's left, and an entry left before it was ever drawn keeps
 * the picture of what was there before (the game). So home is drawn into it first.
 */
function homeOnTop() {
  history.pushState(HOME_TOP, '', '#/');
  repaint();
  afterPaint(settleHome);
}


/**
 * Came back by swiping (or the back button): the phone already slid the screen in from its picture,
 * so screens skip their entrance animation then (it would play a second time). Any step of the app's
 * own brings them back.
 */
const cameBack = (on: boolean) => document.documentElement.classList.toggle('nav-back', on);

function go(hash: string, how: 'push' | 'replace', state: string | null) {
  cameBack(false);
  const from = window.location.hash;
  if (how === 'push') history.pushState(state, '', hash);
  else history.replaceState(state, '', hash);
  const show = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
  if (!slide(from, hash, show)) show();
}

/*
 * Going from screen to screen with the app's own buttons (into the crew, the settings, back with
 * the arrow): a veil in the ground's colour fades over the screen quickly, the next screen goes in
 * under it, and the veil fades away while the screen slides in a little, from the right going in,
 * from the left coming back. Games have their own way in (lib/launch.ts) and out; a swipe back is
 * animated by the phone itself.
 *
 * Not a view transition: iPhones skipped its first frames, so the slide was over almost before it
 * showed, and never changed the strip under the clock while one ran. Not the page's own opacity
 * either: a whole screen fading made the phone put it together anew every frame, and it lagged.
 * A plain veil fades as the game's splash does, the slide is only a move: the phone runs both on
 * its own (animations, not a script's frames). The strip takes, each frame, what the top shows
 * then: the screen's colour under the veil, as much as the veil lets through.
 */

/** How long the veil takes to cover the screen, and to go off the next one (ms). */
const SLIDE_OUT = 110;
const SLIDE_IN = 280;
const easeOut = (k: number) => 1 - (1 - k) ** 3;


/** The screen change is being drawn inside a slide right now. */
let sliding = false;
/** A slide still running (steps that need the new screen drawn wait for it). */
let slideDone: Promise<void> | null = null;
/** The slide running now: stops it where it is (showing the screen it's going to, if asked), and
 *  says how much the veil covered then. */
let stopSlide: ((show: boolean) => number) | null = null;
/** The screens on the way in, to tell going back from going on. */
const trail: string[] = [];

const pathOf = (hash: string) => screenKey(hash).split('?')[0];
const depthOf = (hash: string) => {
  const parts = pathOf(hash).split('/').filter((p) => p && p !== '#');
  return parts[0] === 'games' && parts[1] ? 2 : parts.length ? 1 : 0;
};

/** The veil (one for the app, made the first time). */
let veilEl: HTMLDivElement | null = null;
function veil(): HTMLDivElement {
  if (!veilEl?.isConnected) {
    veilEl = document.createElement('div');
    veilEl.className = 'slide-veil';
    veilEl.setAttribute('aria-hidden', 'true');
    document.body.append(veilEl);
  }
  return veilEl;
}

function slide(from: string, to: string, show: () => void): boolean {
  const key = screenKey(to);
  const back = trail.length > 1 && trail[trail.length - 2] === key ? true : depthOf(to) < depthOf(from);
  if (back) trail.splice(Math.max(0, trail.lastIndexOf(key)));
  trail.push(key);
  if (trail.length > 12) trail.shift();
  // One still running stops where it is: this step shows the screen it was going to (or another).
  const covered = stopSlide ? stopSlide(false) : 0;
  const page = document.getElementById('root');
  if (
    !page ||
    held ||
    isGame(from) ||
    isGame(to) ||
    // Home zooms in on its own, as an iPhone's does (lib/intro.ts): no veil over it.
    pathOf(to) === '#/' ||
    pathOf(from) === pathOf(to) ||
    // The Hub's start page is a layer over home, and blurs it itself: a veil first darkened home for a
    // moment. Back from one of the Hub's areas onto it: it just shows (HubOverlay fades in), no veil.
    (pathOf(to) === '#/hub' && (isHome(pathOf(from)) || pathOf(from).startsWith('#/hub/'))) ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return false;
  const v = veil();
  const bare = ground();
  let strip = topLayer(topColor());
  let phase: 'out' | 'drawn' | 'in' = 'out';
  let shown = false;
  let frame = 0;
  let resolve = () => {};
  const done = new Promise<void>((r) => (resolve = r));
  slideDone = done;
  const outFor = Math.max(1, SLIDE_OUT * (1 - covered));
  v.style.display = 'block';
  v.style.pointerEvents = 'auto';
  v.style.opacity = String(covered);
  /** How long this part has run (ms): a frame never counts for more than two, so the moment the
   *  phone spends drawing the next screen holds the slide a little instead of making it skip. */
  let at = 0;
  let prev = performance.now();
  /** How much the veil covers `t` ms into the current part. */
  const coverAt = (t: number) => (phase === 'out' ? Math.min(1, covered + ((1 - covered) * t) / outFor) : phase === 'in' ? 1 - easeOut(Math.min(1, t / SLIDE_IN)) : 1);
  /** The veil, the screen sliding and the strip under the clock all from the same number, set in
   *  the same frame (as the splash does: a compositor animation starts a moment later on an
   *  iPhone than the strip, and the two part). The strip is set ahead by what the phone shows it late. */
  const draw = () => {
    const k = coverAt(at);
    v.style.opacity = String(k);
    // Under it, what the top of the screen shows now (its own colour, or the ground): asked each frame,
    // as a screen can fade its own colour in under the veil (the Hub's dim, coming as the veil goes).
    strip.set(mix(strip.under(), bare, coverAt(at + STRIP_LAG)));
  };
  const showNext = () => {
    if (shown) return;
    shown = true;
    sliding = true;
    try {
      show();
    } finally {
      sliding = false;
    }
    // The next screen lays its own colour at the top (home its wallpaper's): the strip goes back
    // over it, and comes to it as the veil goes.
    strip.release();
    strip = topLayer(topColor());
  };
  const stop = (andShow: boolean) => {
    cancelAnimationFrame(frame);
    window.clearTimeout(guard);
    const left = coverAt(at);
    if (andShow) showNext();
    // The screen under the veil is drawn anew (an iPhone can leave it unpainted after a veil).
    repaint();
    // Off the page between slides: a hidden layer kept on it could stay on an iPhone's screen in its
    // last state (the ground colour over everything, taps going through) after a big change under it,
    // such as a game opening from the room.
    v.remove();
    strip.release();
    if (stopSlide === stop) stopSlide = null;
    if (slideDone === done) slideDone = null;
    resolve();
    return andShow ? 0 : left;
  };
  const tick = (now: number) => {
    frame = 0;
    at += Math.min(Math.max(0, now - prev), 34);
    prev = now;
    if (phase === 'out' && at >= outFor) {
      // Covered: the next screen goes on the page (unseen yet) and is drawn once…
      phase = 'drawn';
      at = 0;
      showNext();
    } else if (phase === 'drawn') {
      // …then the veil goes off it.
      phase = 'in';
      at = 0;
      v.style.pointerEvents = 'none';
    } else if (phase === 'in' && at >= SLIDE_IN) {
      stop(false);
      return;
    }
    draw();
    frame = requestAnimationFrame(tick);
  };
  stopSlide = stop;
  draw();
  frame = requestAnimationFrame(tick);
  // In case the frames stop (the app in the background): there in any case.
  const guard = window.setTimeout(() => stop(true), 1500);
  return true;
}

/**
 * A screen on the bottom entry with nothing behind it (a game, or the screen a game was left for),
 * and once it's drawn the same screen again in the entry above, so swiping forward shows nothing
 * new (and steps right back).
 */
function rootOnTop(hash: string) {
  go(hash, 'replace', GAME_ROOT);
  repaint();
  afterPaint(() => {
    if (history.state !== GAME_ROOT || window.location.hash !== hash) return;
    history.pushState(GAME_TOP, '', hash);
    history.back();
  });
}

/** Runs once the screen has been drawn (two frames later; a timer in case frames don't come). */
function afterPaint(fn: () => void) {
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    fn();
  };
  // A slide running: the new screen is drawn once it's over.
  if (slideDone) {
    void slideDone.then(() => requestAnimationFrame(() => requestAnimationFrame(once)));
    window.setTimeout(once, 900);
    return;
  }
  requestAnimationFrame(() => requestAnimationFrame(once));
  window.setTimeout(once, 250);
}

/*
 * The history never holds more than two entries, and never anything ahead of the one you're on,
 * so swiping can't bring back an old screen (or show one the phone has no picture of):
 *   home                 [home] or [home, home]  standing on the first: nothing to swipe back to
 *   any other screen     [home, screen]
 *   a running game       [game, game]      standing on the first: nothing to swipe back to
 *   left for a screen    [screen, screen]  the same: it takes the game's place
 */
/** Where the back button of a screen leads, when it was opened from somewhere other than its usual parent. */
const returns = new Map<string, string>();
const pathKey = (hash: string) => hash.replace(/^#/, '').split('?')[0] || '/';

/** The screen to go back to from the one on show: the one it was opened from (see navigate), else `fallback`. */
export const backTo = (fallback: string) => returns.get(pathKey(window.location.hash)) ?? fallback;

/** Whether `to` is the screen `from`, or one that its back buttons lead to. */
function onTheWayBack(to: string, from: string): boolean {
  const before = returns.get(pathKey(from));
  return pathKey(from) === pathKey(to) || (before !== undefined && onTheWayBack(to, before));
}

/**
 * Opens `to`; `from` is the screen its back button leads to (omit it for the screen's usual parent).
 * Going back, the screen keeps its own way back: two screens never lead to each other in a circle.
 */
export function navigate(to: string, from?: string) {
  if (!onTheWayBack(to, from ?? window.location.hash)) {
    if (from) returns.set(pathKey(to), from);
    else returns.delete(pathKey(to));
  }
  step(to);
}

function step(to: string) {
  const hash = `#${to}`;
  if (hash === window.location.hash) return;
  const state = history.state;

  // Stepping down onto the bottom home entry right now: go on from there.
  if (settling) {
    pendingNav = to;
    return;
  }

  // On the top game entry (swiped forward a moment ago): step onto the bottom one first.
  if (state === GAME_TOP) {
    pendingNav = to;
    history.back();
    return;
  }

  // The phone keeps a picture of each entry from when it was last left, and shows it while you swipe
  // onto that entry. So the entry ahead is only left once the game is on screen: its picture is the
  // game too (not the rules page you started from), and swiping forward shows nothing new.
  if (isGame(hash)) {
    if (state === ABOVE_HOME || state === HOME_TOP) {
      // Top entry becomes the game, then (once it's drawn) step back and make the bottom one the game too.
      go(hash, 'replace', GAME_TOP);
      pendingGame = hash;
      afterPaint(() => {
        if (pendingGame === hash && history.state === GAME_TOP) history.back();
      });
    } else {
      // On the bottom entry (home, another game, or the screen a game was left for): the game takes
      // it and (once it's drawn) the one above, and we stand on the bottom one.
      rootOnTop(hash);
    }
    return;
  }

  if (state === GAME_ROOT && !isHome(hash)) {
    // Out of a game to another screen (the room, once the game is over): it takes the game's place
    // right away, with nothing behind it either, its own button leading home. Home on screen first
    // (for the swipe picture below it) would flash up on the way.
    rootOnTop(hash);
    return;
  }

  if (state === GAME_ROOT) {
    // Out of a game, home. iPhones show the last picture of an entry while you swipe back to it,
    // and the bottom entry last showed the game. So home goes on screen there first, then…
    go('#/', 'replace', null);
    // …the game's second entry (ahead) is replaced by home again, standing on the bottom one.
    afterPaint(() => {
      if (history.state !== null || !isHome(window.location.hash)) return;
      homeOnTop();
    });
    return;
  }

  if (isHome(hash)) {
    // Home in the top entry, so the screen just left isn't waiting ahead; once it's drawn, down
    // onto the bottom entry (home as well), so there's nothing to swipe back to.
    go(hash, 'replace', state === ABOVE_HOME || state === HOME_TOP ? HOME_TOP : null);
    repaint();
    afterPaint(settleHome);
    return;
  }
  // From the home entry: one entry on top. From the top one: swap it.
  go(hash, state === ABOVE_HOME || state === HOME_TOP ? 'replace' : 'push', ABOVE_HOME);
}

/** How far in from the side a touch counts as the phone's swipe-through-the-history gesture. */
const EDGE = 18;

/** When the phone last stepped back through the history by itself (a swipe or the back button), 0 if never. */
let swipedAt = 0;

/** Back from a Hub area onto the Hub: the home screen behind it stays dead still (no zoom, no rise). */
export function keepHomeStill() {
  cameBack(true);
  swipedAt = Date.now();
}

/**
 * Home was just reached by the phone's own swipe back (it has already moved the picture of home in
 * as you swiped): asked once by home when it shows, which then skips its own zoom, or it would stand
 * still and then pop. False for anything else (a game closing, the app's own back buttons).
 */
export function takeSwipedBack() {
  // (Stale after a few seconds: a swipe between other screens never asked.)
  const was = Date.now() - swipedAt < 3000;
  // (Spent a moment later, not now: a development double-mount asks twice and must get the same answer.)
  setTimeout(() => (swipedAt = 0), 100);
  return was;
}

if (typeof window !== 'undefined') {
  // iPhones page through the history when a finger starts right at the side of the screen and
  // swipes in, and show their picture of the screen next door while it moves: on home and in a game
  // (or the screen that took its place) that's never wanted (the history only keeps the same screen
  // there, but the picture can be an old one). So a touch that starts at the very edge there isn't
  // handed to the phone at all, not even on a button (the Android home's icons reach the edge):
  // a tap there is passed on to the button by hand, and scrolling from the edge is done by hand.
  // Only text fields keep their own touch (the keyboard comes up from it).
  let edgeY: number | null = null;
  /** A tap started at the edge on something tappable: where, when, and how far it has moved. */
  let edgeTap: { el: HTMLElement; x: number; y: number; t: number; moved: number } | null = null;
  document.addEventListener(
    'touchstart',
    (e) => {
      edgeY = null;
      edgeTap = null;
      if (e.touches.length !== 1 || !e.cancelable) return;
      const { clientX, clientY } = e.touches[0];
      if (clientX > EDGE && clientX < window.innerWidth - EDGE) return;
      const hash = window.location.hash;
      if (!isHome(hash) && !isGame(hash) && history.state !== GAME_ROOT) return;
      const target = e.target as Element | null;
      if (target?.closest?.('input, textarea, select')) return;
      const tappable = target?.closest?.<HTMLElement>('button, a, label, [role="button"]');
      e.preventDefault();
      edgeY = clientY;
      if (tappable) edgeTap = { el: tappable, x: clientX, y: clientY, t: Date.now(), moved: 0 };
    },
    { passive: false },
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      if (edgeY === null || e.touches.length !== 1) return;
      const { clientX, clientY } = e.touches[0];
      if (edgeTap) edgeTap.moved = Math.max(edgeTap.moved, Math.hypot(clientX - edgeTap.x, clientY - edgeTap.y));
      window.scrollBy(0, edgeY - clientY);
      edgeY = clientY;
    },
    { passive: true },
  );
  document.addEventListener(
    'touchend',
    () => {
      // A tap (not a drag, nor a hold: home holds an app from 480 ms on): the button gets it.
      if (edgeTap && edgeTap.moved < 10 && Date.now() - edgeTap.t < 450 && edgeTap.el.isConnected) edgeTap.el.click();
      edgeY = null;
      edgeTap = null;
    },
    { passive: true },
  );
  document.addEventListener(
    'touchcancel',
    () => {
      edgeY = null;
      edgeTap = null;
    },
    { passive: true },
  );

  // Reloaded mid-game: it stays a game entry.
  if (isGame(window.location.hash)) {
    if (history.state !== GAME_TOP) history.replaceState(GAME_ROOT, '', window.location.hash);
  }
  // Opened straight on a deeper screen (a join link): put home underneath.
  else if (!isHome(window.location.hash) && history.state !== ABOVE_HOME) {
    const deep = window.location.hash;
    history.replaceState(null, '', '#/');
    history.pushState(ABOVE_HOME, '', deep);
  }
  let lastHash = window.location.hash;
  window.addEventListener('popstate', () => {
    // A slide still running ends at once: the history moved on (a swipe back, or the app's own step).
    stopSlide?.(true);
    // The app's own step down onto the bottom home entry: the same screen, nothing to do.
    if (settling) {
      settling = false;
      if (pendingNav) {
        const to = pendingNav;
        pendingNav = null;
        step(to);
      }
      return;
    }
    // (Onto a game's entry, or the top ones, it's always the app's own step: nothing lies behind a game.)
    if (!pendingGame && !pendingNav && history.state !== GAME_ROOT && history.state !== GAME_TOP && history.state !== HOME_TOP) {
      cameBack(true);
      swipedAt = Date.now();
      // Swiped back out of a screen (or the back button): a tick to say it's left.
      buzz();
    }
    // Stepped back onto the bottom entry to make it the game as well.
    if (pendingGame) {
      const hash = pendingGame;
      pendingGame = null;
      history.replaceState(GAME_ROOT, '', hash);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      // The game drawn anew once its entries are settled (see repaint).
      repaint();
      return;
    }
    // Swiped forward onto the top game entry: back onto the bottom one (it's the same game, so
    // nothing changes on screen), so there's still nothing to swipe back to.
    if (history.state === GAME_TOP) {
      history.back();
      // Make sure the phone drops its picture of the swipe.
      repaint();
      return;
    }
    if (pendingNav) {
      const to = pendingNav;
      pendingNav = null;
      step(to);
      return;
    }
    // Swiped forward from home onto the top home entry: back down (it's home too, so nothing
    // changes on screen), so there's still nothing to swipe back to.
    if (history.state === HOME_TOP) {
      settleHome();
      repaint();
      return;
    }
    // Swiped back onto home from a screen: drop what's ahead (home again instead, standing on the
    // bottom entry), so there's never anything to swipe forward (left) to, nor back.
    if (history.state === null && isHome(window.location.hash) && !isGame(lastHash) && !isHome(lastHash)) {
      // Not right away: changing the history while the iPhone finishes its swipe can leave its
      // picture of the screen stuck on top of the page.
      window.setTimeout(() => {
        if (history.state !== null || !isHome(window.location.hash)) return;
        homeOnTop();
      }, 600);
      return;
    }
    // An old entry ahead (from an earlier version of the app): never step forward onto a screen.
    if ((isHome(lastHash) || isGame(lastHash)) && history.state === ABOVE_HOME) history.back();
  });
  window.addEventListener('hashchange', () => {
    lastHash = window.location.hash;
  });
}

export const paths = {
  home: '/',
  games: (category?: string) => (category ? `/games?cat=${category}` : '/games'),
  game: (id: string) => `/games/${id}`,
  play: (id: string) => `/play/${id}`,
  players: (next?: string) => (next ? `/players?next=${encodeURIComponent(next)}` : '/players'),
  settings: '/settings',
  profile: '/profile',
  /** The Hub, or one of its areas (hub/areas.ts). */
  hub: (area?: string) => (area ? `/hub/${area}` : '/hub'),
  room: '/room',
  online: (id: string) => `/online/${id}`,
  join: (code: string) => `/join/${code}`,
};

/**
 * Link that opens the app straight on the join screen for this room. `fp`: the host's key
 * fingerprint, after a dot (net/seal.ts): the joining phone then only accepts that host. An app
 * from before reads the code alone (it keeps the first four letters and digits). A staging build of
 * the store app has no website (webUrl in vite.config.ts): its links open the app itself.
 */
export function joinLink(code: string, fp?: string | null) {
  const path = paths.join(fp ? `${code}.${fp}` : code);
  if (window.location.hostname.endsWith('.invalid')) return `prost:/${path}`;
  return `${window.location.origin}${window.location.pathname}#${path}`;
}
