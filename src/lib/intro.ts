import { EASE_OUT } from './listMotion';
import { stand } from './tween';

/*
 * The curve is measured on an iPhone screen recording (60 fps) of unlocking to the home screen: home
 * comes down onto its place, fastest at first. The depth left (1 - 1/scale) shrinks by the same share
 * every frame; here with a time constant of 85 ms over 520 ms, the scale following from it.
 */
const FROM = 1.6;
const TAU = 85;
const MS = 520;
const STEPS = 28;
/** How much further out each app starts, as a share of its way from the middle. */
const OUT = 0.08;
const SCALES = Array.from({ length: STEPS + 1 }, (_, i) => {
  if (i === STEPS) return 1;
  const depth = (1 - 1 / FROM) * Math.exp(-((i / STEPS) * MS) / TAU);
  return +(1 / (1 - depth)).toFixed(4);
});

/** What's on the home screen, in layers that zoom together (the wallpaper under them stays put). */
const LAYERS = ':scope > :is(.sb-pages, .sb-dots-bar, .sb-dock, .os-done, .la-glance, .la-widgets, .la-grid, .la-dock, .la-search)';

/**
 * Holds the animations on their first frame until the phone has drawn it, then lets them all go at
 * once. An animation's clock runs from the moment it is made: the phone took up to 200 ms to draw
 * home, so home first showed a good part of the way in, with frames missing (measured on a screen
 * recording).
 */
function onceDrawn(all: Animation[]) {
  for (const a of all) a.pause();
  requestAnimationFrame(() => requestAnimationFrame(() => all.forEach((a) => a.play())));
}

/**
 * Home comes in as the iPhone's does after unlocking: everything on it as one layer, zoomed in
 * around the middle of the screen, coming down onto its place. No fade (an iPhone has none), so
 * nothing on it is ever see-through or darkened on its way. On opening the app and every time
 * home shows again; transform only, on the phone's compositor.
 */
export function playIntro() {
  const home = document.querySelector<HTMLElement>('.os-home');
  if (!home || typeof home.animate !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const all: Animation[] = [];
  // An Android phone has no zoom: home's content settles in from a touch smaller, Material's emphasized curve.
  if (home.querySelector(':scope .la-grid, :scope .la-dock')) {
    shrinkIntoIcon(home.querySelector<HTMLElement>(':scope .app.returning .app-icon'));
    for (const el of home.querySelectorAll<HTMLElement>(LAYERS)) {
      all.push(
        el.animate(
          [
            { transform: 'scale(0.94)', opacity: 0.6 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 400, easing: EMPHASIZED, fill: 'backwards' },
        ),
      );
    }
    return onceDrawn(all);
  }
  const screen = home.getBoundingClientRect();
  const cx = screen.left + screen.width / 2;
  const cy = screen.top + screen.height / 2;
  // On top of the layer's zoom each app and widget on the page that shows has a little motion of its
  // own: it starts a bit further out and bigger and follows a beat after the ones nearer the middle.
  // They all end with the zoom, in one frame: each end has the phone draw the page again.
  const far = Math.hypot(screen.width / 2, screen.height / 2) || 1;
  for (const el of home.querySelectorAll<HTMLElement>(':scope .sb-pages :is(.app, .sb-widget), :scope .la-grid .app, :scope .la-widgets .widget')) {
    const r = el.getBoundingClientRect();
    if (r.right <= screen.left || r.left >= screen.right) continue;
    const dx = r.left + r.width / 2 - cx;
    const dy = r.top + r.height / 2 - cy;
    const k = Math.min(1, Math.hypot(dx, dy) / far);
    const delay = k * 60;
    all.push(
      el.animate(
        [{ transform: `translate(${dx * OUT}px, ${dy * OUT}px) ${stand(1.1)}` }, { transform: `translate(0px, 0px) ${stand(1)}` }],
        { duration: MS - delay, delay, easing: EASE_OUT, fill: 'backwards' },
      ),
    );
  }
  // The layers last: measuring comes first, before their zoom moves everything.
  for (const el of home.querySelectorAll<HTMLElement>(LAYERS)) {
    const r = el.getBoundingClientRect();
    // Each layer scaled around the same point, the screen's middle: together they move as one.
    const origin = `${cx - r.left}px ${cy - r.top}px`;
    // (Set beside the animation, not in it: an iPhone can't leave that property to the compositor.)
    el.style.transformOrigin = origin;
    const zoom = el.animate(
      SCALES.map((s) => ({ transform: stand(s) })),
      { duration: MS, easing: 'linear', fill: 'backwards' },
    );
    zoom.onfinish = zoom.oncancel = () => {
      el.style.transformOrigin = '';
    };
    all.push(zoom);
  }
  onceDrawn(all);
}

/** Android's emphasized curve, for its way back home. */
const EMPHASIZED = 'cubic-bezier(0.05, 0.7, 0.1, 1)';

/**
 * Back from a game on Android, its window goes back into the icon it came from: a card in the
 * icon's colour, the whole screen at first, shrinks onto the icon (a circle closing onto it) and gives way to it at the end. Clip-path and opacity only, on the compositor.
 */
function shrinkIntoIcon(icon: HTMLElement | null) {
  if (!icon) return;
  const r = icon.getBoundingClientRect();
  const w = window.innerWidth;
  const h = window.innerHeight;
  // An icon off the screen (another page of home) has nowhere to go back into.
  if (r.right <= 0 || r.left >= w || r.bottom <= 0 || r.top >= h) return;
  // The tile's paint is the icon's `--tile` (pop.css: its ::before carries it, the icon has no background).
  const look = getComputedStyle(icon);
  // A circle that closes onto the icon (the icon is round here): one big enough to reach the farthest
  // corner, scaled down about its middle, which sits on the icon's. Transform and opacity only, so it
  // runs on the compositor (a clip-path animation is drawn again every frame on the main thread).
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const reach = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
  const card = document.createElement('div');
  card.setAttribute('aria-hidden', 'true');
  card.style.cssText = `position:fixed;left:${cx - reach}px;top:${cy - reach}px;width:${2 * reach}px;height:${2 * reach}px;border-radius:50%;z-index:50;pointer-events:none;will-change:transform,opacity;background:${look.getPropertyValue('--tile').trim() || look.backgroundColor}`;
  document.body.append(card);
  const end = `scale(${r.width / (2 * reach)})`;
  const anim = card.animate(
    [
      { transform: 'none', opacity: 1, easing: EMPHASIZED },
      { transform: end, opacity: 1, offset: 0.78 },
      { transform: end, opacity: 0 },
    ],
    { duration: 280, fill: 'forwards' },
  );
  const gone = () => card.remove();
  anim.onfinish = gone;
  anim.oncancel = gone;
  // In case the frames stop (the app in the background): gone in any case.
  window.setTimeout(gone, 1200);
}
