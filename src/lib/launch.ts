/*
 * Opening a game from the home screen: the screen is the game's colour at once (the strip
 * under the clock along with it, frame by frame), the emoji glides from the icon to the middle and
 * grows; the game's page loads behind the splash, and the splash fades (the strip with it).
 * Coming back, the home screen lets that icon settle again.
 *
 * The splash is a plain element on the page, outside React: it has to stay put while one screen
 * goes and the next one comes. Only opacity and transforms move: nothing is laid out again.
 */

import { sfx } from './fx';
import { playIntro } from './intro';
import { holdScreen } from './router';
import { coverTop, holdIcons, mix, STRIP_LAG, topColor, topLayer, tone } from './themeColor';

/** The emoji's glide to the middle (the colour is there at once), staying as the splash, fading out (ms). */
const GROW = 420;
const HOLD = 480;
const FADE = 320;
/** The splash going at once, back on the screen it came from (ms). */
const CUT = 140;

/** How long a splash shows before it fades (the start-up screen keeps to it too). */
export const SPLASH_MS = GROW + HOLD;

let last: string | null = null;
/** The splash's colour on the strip under the clock, while one shows. */
let strip: ReturnType<typeof topLayer> | null = null;

/**
 * Fill the screen with the game's splash, the emoji coming out of the tapped icon, then go. Without
 * an icon (or with reduced motion) it just goes. `glyphs` are the emoji on the splash (two for
 * Princess/King).
 */
export function launch(icon: Element | null, game: { id: string; color: string; emoji: string }, go: () => void, glyphs: string[] = [game.emoji]) {
  last = game.id;
  sfx.open();

  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!icon || reduce || typeof document === 'undefined') {
    go();
    return;
  }
  document.querySelector('.launch-veil')?.remove();
  strip?.release();
  strip = null;
  const r = icon.getBoundingClientRect();
  const veil = document.createElement('div');
  veil.className = 'launch-veil';
  veil.setAttribute('aria-hidden', 'true');
  veil.style.setProperty('--c', game.color);
  const fill = document.createElement('span');
  fill.className = 'launch-fill';
  const emoji = document.createElement('span');
  // The game's own drawing on the icon tapped comes along; else its emoji.
  const art = icon.querySelector('svg.game-art');
  emoji.className = !art && glyphs.length > 1 ? 'launch-emoji app-duo' : 'launch-emoji';
  if (art) emoji.append(art.cloneNode(true));
  else
    for (const g of glyphs) {
      const part = document.createElement(glyphs.length > 1 ? 'i' : 'span');
      part.textContent = g;
      emoji.append(part);
    }
  // The emoji starts just on the icon's and glides to the middle as the colour comes in: from the
  // same moment, along the same curve, never a moment on its own over the home screen.
  // (From where the picture really stands once it's on the page: the middle of the layer, not the window's.)
  let dx = 0;
  let dy = 0;
  const small = (r.width * 0.5) / 110;
  emoji.style.willChange = 'transform';
  // Not in a straight line: on a gentle arc, bowed to one side (as a thing tossed moves), the bow
  // largest halfway.
  let far = 1;
  let bow = 0;
  // Drawn once at its full size and scaled down to the icon's: a phone draws a scaled layer at the
  // biggest scale it will reach, so it is as sharp on the way as when it has arrived. (Grown by its
  // font size instead, a phone kept the small drawing and swapped in the sharp one at the end: a
  // visible jump from soft to sharp.) The shadow is in the same layer and grows with it.
  const at = (k: number) => {
    if (k >= 1) return 'none';
    const lift = bow * 4 * k * (1 - k);
    return `translate(${dx * (1 - k) + (-dy / far) * lift}px, ${dy * (1 - k) + (dx / far) * lift}px) scale(${small + (1 - small) * k})`;
  };
  veil.append(fill, emoji);
  fill.style.opacity = '1';
  document.body.append(veil);
  const mid = emoji.getBoundingClientRect();
  dx = r.left + r.width / 2 - (mid.left + mid.width / 2);
  dy = r.top + r.height / 2 - (mid.top + mid.height / 2);
  far = Math.hypot(dx, dy) || 1;
  bow = Math.min(60, far * 0.18);
  emoji.style.transform = at(0);

  // The colour is there at once all over, and the strip under the clock with it: both set in the
  // same frame from the same number (a compositor animation for the colour would start a moment
  // later on an iPhone than the strip, and the two would part). The strip goes from what was there
  // to the splash's colour along its top, and back to the game's ground.
  // The splash's colours as plain sRGB, the same ones for the page and the strip: an iPhone shows a
  // colour written in OKLCH in its wider range, the strip can't, and the two would differ.
  // The game's colour as the page has it (a game's may be one of the palette's variables).
  const base = getComputedStyle(veil).getPropertyValue('--c').trim() || game.color;
  const color = tone(base, 0.87, 1.03);
  fill.style.background = `linear-gradient(180deg, ${color} 0%, ${tone(base, 0.76)} 55%, ${tone(base, 0.68, 0.95)} 100%)`;
  const from = topColor();
  const icons = holdIcons();
  const layer = (strip = topLayer(from));
  const start = performance.now();
  // The glide runs on the phone's compositor (set from a script each frame, the grown emoji and its
  // shadow were drawn anew every frame: it stuttered). Its curve is the colour's, point by point,
  // and it starts at the colour's zero.
  let glide: Animation | null = null;
  if (typeof emoji.animate === 'function') {
    const N = 24;
    // Swooshes in: quick off the icon, a long soft arrival (no abrupt stop), then it keeps drifting
    // a touch bigger while it holds, so it never stands dead still before it goes.
    glide = emoji.animate(
      [
        ...Array.from({ length: N + 1 }, (_, i) => ({ transform: at(swoosh(i / N)), offset: (i / N) * (GROW / (GROW + HOLD)) })),
        { transform: `scale(${DRIFT})`, offset: 1 },
      ],
      { duration: GROW + HOLD, easing: 'linear', fill: 'forwards' },
    );
    glide.startTime = start;
  }
  const fadeAt = GROW + HOLD;
  /** The time between frames (ms), as it goes: 60 a second, 120, 30 when saving power. */
  let step = 1000 / 60;
  let prev = 0;
  /** How long the splash has shown (ms). Once grown, a frame never counts for more than two: the
   *  moment the phone spends drawing the game's page behind the splash holds the splash a little
   *  longer instead of making the fade skip ahead. */
  let shown = 0;
  let gone = false;
  // The page goes into the history now, while home still shows: an iPhone keeps a picture of each
  // entry from when it's left and shows it on a swipe back (home, not the splash). The page itself
  // shows once the splash covers the screen.
  const show = holdScreen();
  const done = () => {
    show();
    if (gone) return;
    gone = true;
    veil.remove();
    layer.release();
    icons();
    if (strip === layer) strip = null;
  };
  // The colour is there at once, and comes in the way the strip does (the phone blends the strip to
  // the colour it is given over ~50 ms, measured on a screen recording: 40% in the first frame, 93%
  // three frames on). Going out the strip showed 40 ms ahead of the page with STRIP_LAG (60): this
  // phone takes ~20.
  // Both the page's colour coming in and its fade out are animations on the compositor: the page
  // loading behind the splash can't make them stutter. Only the strip is set from a script, each
  // frame, from the fade's own clock.
  const OUT_LAG = 20;
  if (typeof fill.animate === 'function') fill.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 70, easing: 'linear' });
  let fade: Animation | null = null;
  /**
   * The picture flies on to the game page's own (top right, tilted) while the colour fades, and is
   * swapped for it in the last stretch, so it never leaves and comes back as a different picture.
   * False when the page has no such picture (the splash's picture then just fades).
   */
  const flyToPage = () => {
    const target = document.querySelector<HTMLElement>('.detail-emoji');
    const there = target?.querySelector('svg.game-art');
    const here = emoji.querySelector('svg.game-art');
    if (!target || !there || !here || typeof emoji.animate !== 'function') return false;
    // It sets off from where the hold's drift has it (a touch grown), so nothing jumps; measured
    // without the drift (both in this one frame, nothing is drawn in between).
    const now = getComputedStyle(emoji).transform;
    glide?.cancel();
    emoji.style.transform = 'none';
    // The page's picture bobs: held still where it is, so this one lands on exactly it, then let go.
    target.style.animationPlayState = 'paused';
    const a = here.getBoundingClientRect();
    const t = there.getBoundingClientRect();
    const m = new DOMMatrix(getComputedStyle(target).transform);
    const turn = Math.atan2(m.b, m.a);
    const size = parseFloat(getComputedStyle(there).width) * Math.hypot(m.a, m.b);
    if (!a.width || !size) return false;
    const dx = t.left + t.width / 2 - (a.left + a.width / 2);
    const dy = t.top + t.height / 2 - (a.top + a.height / 2);
    const to = `translate(${dx}px, ${dy}px) rotate(${turn}rad) scale(${size / a.width})`;
    const opts = { duration: FADE, fill: 'forwards' as const };
    // The page's picture is cut off by its card (it sticks out past the card's top right). This one
    // is cut by the same edges the whole way, rounded corners and all, from a layer that stays put
    // (open downward: it starts below the card). Else the bits outside the card show, then pop away.
    const card = target.closest('.detail-hero');
    if (card) {
      const c = card.getBoundingClientRect();
      const wrap = document.createElement('div');
      wrap.className = 'launch-clip';
      wrap.style.clipPath = `inset(${c.top}px ${window.innerWidth - c.right}px -4000px ${c.left}px round ${getComputedStyle(card).borderTopRightRadius} ${getComputedStyle(card).borderTopRightRadius} 0 0)`;
      veil.append(wrap);
      wrap.append(emoji);
    }
    emoji.animate([{ transform: now === 'none' ? 'none' : now }, { transform: to }], { ...opts, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' });
    // The shadows grow into the page picture's (its two filters, in pixels, divided by the scale this one lands at, since the scale grows them too), so nothing changes when the pictures trade places.
    const k = size / a.width;
    const landed = (f: string) => f.replace(/(-?[\d.]+)px/g, (_, n) => `${parseFloat(n) / k}px`);
    for (const [from, to2] of [[emoji, target], [here, there]] as const) {
      const end = getComputedStyle(to2).filter;
      if (end && end !== 'none') from.animate([{ filter: getComputedStyle(from).filter }, { filter: landed(end) }], { ...opts, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' });
    }
    // The two pictures trade places in one and the same frame: both animations start together and
    // share a clock, so the page's turns on exactly as this one goes. (Overlapping, even for a frame,
    // both shadows showed at once: the shadow darkened as it landed and then lightened again. A
    // crossfade left both half see-through.)
    emoji.animate([{ opacity: 1, offset: 0 }, { opacity: 1, offset: SWAP }, { opacity: 0, offset: SWAP + 0.0001 }, { opacity: 0, offset: 1 }], { ...opts, easing: 'linear' });
    const own = target.animate([{ opacity: 0, offset: 0 }, { opacity: 0, offset: SWAP }, { opacity: 1, offset: SWAP + 0.0001 }, { opacity: 1, offset: 1 }], { ...opts, easing: 'linear' });
    own.onfinish = () => {
      own.cancel();
      target.style.animationPlayState = '';
    };
    return true;
  };
  // Back on the screen it was opened from while the splash still shows (a quick swipe or back
  // button): it goes at once, quickly faded, instead of playing on over that screen.
  let away = false;
  let cut = false;
  const frame = (now: number) => {
    if (gone || !veil.isConnected) return done();
    if (location.hash !== before) away = true;
    else if (away && !cut) {
      cut = true;
      veil.style.pointerEvents = 'none';
      glide?.cancel();
      fade?.cancel();
      if (typeof veil.animate !== 'function') return done();
      veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CUT, easing: 'ease-out', fill: 'forwards' }).onfinish = done;
      layer.set(layer.under());
      return;
    }
    if (!prev || now - start < GROW) shown = now - start;
    else if (now > prev) shown += Math.min(now - prev, 2 * step);
    if (prev && now > prev) step += (Math.min(50, now - prev) - step) * 0.3;
    prev = now;
    if (!glide) emoji.style.transform = at(1);
    if (!fade && shown >= fadeAt) {
      veil.style.pointerEvents = 'none';
      if (typeof fill.animate === 'function') {
        const N = 16;
        // The colour fades; the picture stays on top and goes on its own (below).
        fade = fill.animate(
          Array.from({ length: N + 1 }, (_, i) => ({ opacity: 1 - inOut(i / N) })),
          { duration: FADE, easing: 'linear', fill: 'forwards' },
        );
        fade.onfinish = done;
        // No page picture to land on: it swooshes out the way it came in, growing on as it fades.
        if (!flyToPage()) emoji.animate([{ opacity: 1, transform: `scale(${DRIFT})` }, { opacity: 0, transform: `scale(${DRIFT * 1.08})` }], { duration: FADE * 0.6, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
      } else return done();
    }
    // The phone shows the strip a little late (themeColor.ts STRIP_LAG): it is set that much ahead,
    // and both show the same at the same moment. Fading out, the page underneath is the game's now.
    if (fade) layer.set(mix(layer.under(), color, 1 - inOut((Number(fade.currentTime ?? 0) + OUT_LAG) / FADE)));
    else layer.set(color);
    requestAnimationFrame(frame);
  };
  const before = location.hash;
  requestAnimationFrame(frame);

  go();
  window.setTimeout(show, GROW);
  // In case the frames stop (a tab in the background): gone in any case.
  window.setTimeout(done, GROW + HOLD + FADE + 1500);
}

/** The start-up screen's dark (index.html), and how long it takes to fade into the app (ms). */
export const BOOT_GROUND = '#20211c';
const BOOT_FADE = 300;

/**
 * The start-up screen fading into the app: its dark leaves the strip under the clock frame by frame
 * along with it (set as far ahead as the phone blends, as for a splash), to whatever the app shows
 * at the top by then. Until this runs the strip stays the start-up screen's (main.tsx covers it).
 */
export function fadeBoot(boot: HTMLElement) {
  // Under it, home's apps settle in as it fades.
  playIntro();
  boot.classList.add('done');
  boot.style.transition = 'none';
  boot.style.opacity = '1';
  const start = performance.now();
  let gone = false;
  const done = () => {
    if (gone) return;
    gone = true;
    coverTop(null);
    boot.remove();
  };
  const frame = (now: number) => {
    if (gone) return;
    const t = now - start;
    if (t >= BOOT_FADE) return done();
    boot.style.opacity = String(1 - inOut(t / BOOT_FADE));
    const ahead = inOut((t + STRIP_LAG) / BOOT_FADE);
    coverTop(ahead >= 1 ? null : mix(BOOT_GROUND, topColor(), ahead));
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // In case the frames stop (the app sent to the background meanwhile): gone in any case.
  window.setTimeout(done, BOOT_FADE + 500);
}

/** The glide in: off quickly, then a long soft arrival (ease-out quartic, 0 to 1). */
export const swoosh = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return 1 - (1 - t) ** 4;
};

/** How much bigger the splash drifts while it holds (it never stands dead still). */
const DRIFT = 1.035;

/** When the splash's picture hands over to the page's on landing (a share of the flight). */
const SWAP = 0.985;

/** Slow in, slow out (0 to 1), and never steep: a strip a moment off would show a shade off. */
const inOut = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** The game opened last from the home screen: its icon settles back when home shows again. */
export function lastLaunched(): string | null {
  const id = last;
  last = null;
  return id;
}
