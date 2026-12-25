/*
 * The colour of the strip under the phone's clock (and of the browser's bar on Android): always
 * what the app shows at the top right now. On a plain screen that's the ground; over it a splash,
 * a dimmed backdrop, a wallpaper lay their own colour (`tintTop`), the newest on top.
 *
 * On an iPhone's home-screen app the strip takes the colour of .top-edge (global.css; set on that
 * element alone, so nothing else is styled again when it changes); elsewhere the theme-color tag.
 */

import { native, toNative } from './native';

/** The ground colour of each look (light, dark): the browser's bar and the strip under the clock take it. */
export const GROUND = ['#f2f2f7', '#262624'] as const;

/** Light or dark chosen in Settings (null: as the phone is). */
let forced: 'light' | 'dark' | null = null;
let pair: [string, string] = [GROUND[0], GROUND[1]];
/** Colours laid over the top of the screen, oldest first. */
const layers: { color: string }[] = [];
/** The start-up screen's colour while it lies over everything (null once it's gone). */
let cover: string | null = null;

function paint() {
  if (typeof document === 'undefined') return;
  const laid = cover ?? layers[layers.length - 1]?.color;
  const top = laid;
  tellApp(top);
  // The store app has no strip and no browser bar: the page itself reaches the edge. Writing them
  // there with every frame of a fade laid the whole page out again each time, for nothing to see.
  if (native) return;
  const edge = document.querySelector<HTMLElement>('.top-edge');
  if (edge) {
    edge.style.backgroundColor = top ?? '';
    nudge();
  }
  const phoneDark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const dark = forced ? forced === 'dark' : m.media ? m.media.includes('dark') : phoneDark;
    m.content = top ?? (dark ? pair[1] : pair[0]);
  });
}

/** Whether the clock and battery over this colour read best light (on a dark colour) or dark. */
export function lightIconsOn(color: string): boolean {
  const c = parseColor(color);
  if (!c) return true;
  const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  // WCAG relative luminance; 0.179 is where white and black text have the same contrast.
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]) < 0.179;
}

let told = '';
/** The clock's colour held as it was (a splash on its way through), null when it follows the top. */
let heldIcons: boolean | null = null;

/**
 * Keep the clock and battery the colour they are now until the returned function is called. A
 * splash passes over in about a second: following its colour, the clock flipped white, black and
 * white again on the way through (and the phone fades each flip, which reads as a smudge).
 */
let holds = 0;
export function holdIcons(): () => void {
  if (!holds++) heldIcons = told ? (JSON.parse(told) as { dark: boolean }).dark : lightIconsOn(topColor());
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--holds) return;
    heldIcons = null;
    paint();
  };
}
/**
 * The store app draws the page edge to edge (under the clock and the home indicator), so the page
 * is all there is to colour them. It only needs to hear two things: whether the clock reads light
 * or dark over what is at the top now, and the ground (the colour at the bottom edge, under the
 * home indicator). Said when either changes, not with every frame of a fade.
 *
 * Android's page ends below the clock, and the app paints the ground behind it (mobile/App.tsx).
 */
function tellApp(top: string | undefined) {
  const base = ground();
  const g = parseColor(base);
  const behind = native?.platform === 'android' ? base : (top ?? base);
  const msg = { type: 'bars' as const, dark: heldIcons ?? lightIconsOn(behind), ground: g ? hexOf(g) : null };
  const key = JSON.stringify(msg);
  if (key === told) return;
  told = key;
  toNative(msg);
}

/**
 * An iPhone looks at the colour of what's fixed along the top only when something fixed comes or
 * goes on the page (WebKit: a fixed element added or removed), not when a colour changes. So each
 * time the strip's colour changes, a speck in the middle (no size, nothing to see, never along an
 * edge) turns fixed or back: the phone looks again, the strip takes the new colour that frame.
 */
let speck: HTMLElement | null = null;
/** A turn of the speck is coming (at the end of the script running now). */
let nudging = false;
function nudge() {
  // Once however often the colour changes in one go (a screen going and the next one coming, each
  // laying or taking away a colour): turned twice, the speck would be as it was, and the phone
  // wouldn't look again.
  if (nudging) return;
  nudging = true;
  queueMicrotask(() => {
    nudging = false;
    if (!speck?.isConnected) {
      speck = document.createElement('i');
      speck.setAttribute('aria-hidden', 'true');
      speck.style.cssText = 'position:absolute;top:50%;left:50%;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none';
      document.body?.append(speck);
    }
    speck.style.position = speck.style.position === 'fixed' ? 'absolute' : 'fixed';
  });
}

// The phone switching between light and dark (with Auto): the bar along.
if (typeof matchMedia === 'function') matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', paint);

/** Colour the browser's bar and the strip under the clock (light mode, dark mode). */
export function setThemeColor(light: string, dark: string) {
  pair = [light, dark];
  paint();
}

/** Light or dark as chosen in Settings: the page (html[data-theme]) and the bars follow. */
export function setTheme(theme: 'light' | 'dark' | null) {
  forced = theme;
  if (theme) document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  paint();
}

/**
 * The start-up screen (index.html) lies over the whole app while it shows: the strip under the clock
 * keeps its colour, whatever the app lays at the top underneath meanwhile (a wallpaper, a game's
 * colour). Set as it fades, null when it's gone. The colours under it go on as usual (`topColor`).
 */
export function coverTop(color: string | null) {
  if (color === cover) return;
  cover = color;
  paint();
}

/** Told when a layer changes or goes, so the ones over it can lay themselves over what's there now. */
const watchers = new Set<(changed: object) => void>();
function changed(layer: object) {
  for (const w of [...watchers]) w(layer);
}

/** Lay a colour over the top of the screen, to change as it goes (`set`) and take away (`release`). */
export function topLayer(color: string) {
  const layer = { color };
  layers.push(layer);
  paint();
  return {
    set(next: string) {
      if (next === layer.color) return;
      layer.color = next;
      if (layers[layers.length - 1] === layer) paint();
      else changed(layer);
    },
    release() {
      const i = layers.indexOf(layer);
      if (i < 0) return;
      layers.splice(i, 1);
      paint();
      changed(layer);
    },
    /**
     * Calls `fn` whenever a layer under this one changes colour or goes (the top shows something
     * else under it now). Returns a stop function.
     */
    onUnder(fn: () => void) {
      const w = (other: object) => {
        const mine = layers.indexOf(layer);
        const theirs = layers.indexOf(other as typeof layer);
        // Under this one (or gone from under it).
        if (other !== layer && mine >= 0 && (theirs < 0 || theirs < mine)) fn();
      };
      watchers.add(w);
      return () => {
        watchers.delete(w);
      };
    },
    /** What would show at the top without this layer: the ones under it, or the ground. */
    under() {
      const i = layers.indexOf(layer);
      return (i > 0 ? layers[i - 1].color : null) ?? ground();
    },
  };
}

/** How late an iPhone shows the strip under the clock what it's given (ms): calibrated on a screen recording (33 ms was too little, 100 ms too much). */
export const STRIP_LAG = 60;

/**
 * While `el` is on screen, the strip under the clock goes along with how much of it shows: fading in
 * or out by an animation or transition of its own (a screen coming back, an overlay appearing or
 * going), or faded by hand (pulled down by a finger). Each frame it takes the colour the top of the
 * screen shows: what was there (`from`) and `to` mixed by the element's opacity, set ahead by the
 * little the phone's strip is late. Returns a stop function.
 */
export function followFade(el: Element, from: string | (() => string), to: string | (() => string), set: (color: string) => void): () => void {
  // Either fixed, or asked afresh each frame (what lies under can change while it's on screen).
  const at = (c: string | (() => string)) => (typeof c === 'function' ? c() : c);
  let frame = 0;
  let settle = 0;
  let prev = { t: 0, o: -1 };
  let slope = 0;
  // Where the strip was last set (as an opacity), -1 before the first.
  let lead = -1;
  const moving = () => typeof el.getAnimations === 'function' && el.getAnimations().some((a) => a.playState === 'running' || a.pending);
  const opacity = () => Math.min(1, Math.max(0, parseFloat(getComputedStyle(el).opacity)));
  const tick = (now: number) => {
    frame = 0;
    window.clearTimeout(settle);
    if (!el.isConnected) return;
    const o = opacity();
    const on = moving();
    const dt = now - prev.t;
    // The phone shows the strip a little late: given what will show then, along the way it's going
    // (an animation, or a finger moving it by hand: both go on in the same frame as the page).
    // Still going the same way (a finger let go and the closing fade takes over, slower, from the same
    // opacity), the strip never steps back: it would darken again for a frame, the top fading behind
    // the rest of the dim.
    const was = slope;
    slope = prev.o >= 0 && dt > 0 && dt < 100 ? (o === prev.o ? slope : (o - prev.o) / dt) : 0;
    let ahead = Math.min(1, Math.max(0, Number.isNaN(o + slope * STRIP_LAG) ? 1 : o + slope * STRIP_LAG));
    if (lead >= 0 && slope < 0 && was <= 0) ahead = Math.min(ahead, lead);
    if (lead >= 0 && slope > 0 && was >= 0) ahead = Math.max(ahead, lead);
    lead = ahead;
    prev = { t: now, o };
    set(mix(at(from), at(to), ahead));
    if (on) frame = requestAnimationFrame(tick);
    // A finger that stops: the strip was set ahead, so it comes to where the page really is.
    else if (slope) settle = window.setTimeout(() => ((prev = { t: 0, o: -1 }), tick(performance.now())), 120);
  };
  const wake = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };
  tick(performance.now());
  // A class or style that starts a fade (closing), or a finger moving it: look again.
  const watch = typeof MutationObserver === 'function' ? new MutationObserver(wake) : null;
  watch?.observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
  el.addEventListener('transitionrun', wake);
  el.addEventListener('animationstart', wake);
  return () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(settle);
    watch?.disconnect();
    el.removeEventListener('transitionrun', wake);
    el.removeEventListener('animationstart', wake);
  };
}

/** Lay a colour over the top of the screen; the function returned takes it away again. */
export function tintTop(color: string): () => void {
  const layer = topLayer(color);
  return layer.release;
}

/** The colour at the top now: the newest one laid there, or the page's ground. */
export function topColor(): string {
  return layers[layers.length - 1]?.color ?? ground();
}

/** The page's ground colour (what shows where nothing is drawn). */
export function ground(): string {
  const bg = typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  return bg || pair[1];
}

type RGBA = [number, number, number, number];

/** A CSS colour as the browser gives it back: #hex, rgb()/rgba(), color(srgb …), oklab(), oklch(). Else null. */
export function parseColor(css: string): RGBA | null {
  const s = css.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,8})$/.exec(s)?.[1];
  if (hex) {
    const full = hex.length < 6 ? [...hex].map((c) => c + c).join('') : hex;
    const n = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), full.length >= 8 ? n(6) / 255 : 1];
  }
  const nums = (body: string) => body.split(/[\s,/]+/).filter(Boolean).map(Number);
  const rgb = /^rgba?\((.*)\)$/.exec(s)?.[1];
  if (rgb) {
    const [r, g, b, a = 1] = nums(rgb);
    return [r, g, b, a];
  }
  const srgb = /^color\(srgb (.*)\)$/.exec(s)?.[1];
  if (srgb) {
    const [r, g, b, a = 1] = nums(srgb);
    return [r * 255, g * 255, b * 255, a];
  }
  // What color-mix(in oklab …) and oklch() come back as. Lightness may be a percentage.
  const ok = /^(oklab|oklch)\((.*)\)$/.exec(s);
  if (ok) {
    const [l, x, y, a = 1] = ok[2]
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map((v) => (v.endsWith('%') ? parseFloat(v) / 100 : v === 'none' ? 0 : parseFloat(v)));
    if ([l, x, y, a].some(Number.isNaN)) return null;
    const [A, B] = ok[1] === 'oklch' ? [x * Math.cos((y * Math.PI) / 180), x * Math.sin((y * Math.PI) / 180)] : [x, y];
    return [...fromOklab(l, A, B), a];
  }
  return null;
}

/** An OKLab colour in sRGB, 0 to 255 each (clipped to the screen's range). */
function fromOklab(L: number, A: number, B: number): [number, number, number] {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const gam = (v: number) => 255 * Math.max(0, Math.min(1, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
  return [
    gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    gam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const hexOf = ([r, g, b]: number[]) => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

/** Between two colours: `a` at 0, `b` at 1. */
export function mix(a: string, b: string, k: number): string {
  const x = parseColor(a);
  const y = parseColor(b);
  if (!x || !y) return k < 0.5 ? a : b;
  return hexOf([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * k));
}

/** `css` (with its own see-through-ness) laid over the colour at the top now. */
export function overTop(css: string, on: string = topColor()): string {
  const over = parseColor(css);
  const under = parseColor(on);
  if (!over || !under) return on;
  const a = over[3];
  return hexOf([0, 1, 2].map((i) => under[i] * (1 - a) + over[i] * a));
}

/** A colour made lighter or darker and more or less vivid in OKLCH (as the CSS `oklch(from …)` in pop.css). */
export function tone(css: string, kl: number, kc = 1): string {
  const c = parseColor(css);
  if (!c) return css;
  const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [lin(c[0]), lin(c[1]), lin(c[2])];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s) * kl;
  const A = (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s) * kc;
  const B = (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s) * kc;
  return hexOf(fromOklab(L, A, B));
}
