import { followFade, topColor, topLayer } from './themeColor';
import { EMPHASIZED, glide, PUSH, stand } from './tween';

/*
 * From one screen to the next, the way the phone's own apps do it. iPhone: the next one comes in from
 * the right over the old one, which gives way a little; back, the other way round. Android: both go a
 * little to the side while one fades over the other. From home it grows out of the icon that was tapped.
 *
 * What moves are two still copies of the page, before and after, each a layer of its own that the
 * phone's animator moves: nothing is laid out or drawn on the way. The real next screen stands
 * finished under them all along. (A veil fading over the old screen and off the next one left the
 * screen empty for a moment, and the ground jumped from one screen's colour to the other's.)
 */

export type Way = 'on' | 'back' | 'open';

/** How long it takes (ms), and how long taps wait: the second tap of a double one never reaches the next screen. */
const MS = { on: 420, back: 380, open: 380 };
const DEAF = 200;

/** The colours a page can have of its own (Settings.css): a copy keeps them when the page's go. */
export const COLOURS = ['--bg', '--surface', '--surface-2', '--line', '--ink', '--ink-2', '--muted', '--fill', '--fill-2', '--seg-on', '--glass', '--search'];

/** Where the last tap was: the icon a screen opens from. */
let tap = { x: 0, y: 0 };
if (typeof window !== 'undefined') window.addEventListener('pointerdown', (e) => (tap = { x: e.clientX, y: e.clientY }), { capture: true, passive: true });

/** The page as it stands, still: with the sheets over it, scrolled as it is. Put into `stage`. */
function still(stage: Element): HTMLElement {
  const page = document.createElement('div');
  page.className = 'page-still';
  // Nothing in it can be tapped or written in (the stage itself takes the taps meanwhile, see DEAF).
  page.setAttribute('inert', '');
  const look = getComputedStyle(document.documentElement);
  for (const name of COLOURS) page.style.setProperty(name, look.getPropertyValue(name));
  const roll = document.createElement('div');
  page.append(roll);
  const scrolled: [to: Element, top: number, left: number][] = [[roll, window.scrollY, 0]];
  for (const el of document.body.children) {
    // (Not the drawings' definitions, the strip under the clock, the start-up screen or these copies.)
    if (el.localName !== 'div' || el === stage || el.id === 'boot' || el.classList.contains('top-edge')) continue;
    const copy = el.cloneNode(true) as Element;
    copy.removeAttribute('id');
    const parts = copy.querySelectorAll('*');
    el.querySelectorAll('*').forEach((from, i) => {
      if (from.scrollTop || from.scrollLeft) scrolled.push([parts[i], from.scrollTop, from.scrollLeft]);
    });
    roll.append(copy);
  }
  stage.append(page);
  for (const [to, top, left] of scrolled) Object.assign(to, { scrollTop: top, scrollLeft: left });
  return page;
}

/** Shows the next screen (`show`) and moves over to it. Returns what ends it at once; `done` runs when it is over, in any case. */
export function turn(way: Way, show: () => void, done: () => void): () => void {
  const back = way === 'back';
  const android = document.documentElement.dataset.os === 'android';
  const stage = document.createElement('div');
  stage.className = 'page-turn';
  stage.setAttribute('aria-hidden', 'true');
  // On the page from the start, and its parts never moved: only then a part can be scrolled, and stays so.
  document.body.append(stage);
  const before = topColor();
  const old = still(stage);
  show();
  // The strip under the clock goes along (its colour is set by hand: lib/themeColor.ts).
  const strip = topLayer(before);
  const after = () => strip.under();

  let frame = 0;
  let halt = () => {};
  let unfollow = () => {};
  const hear = window.setTimeout(() => (stage.style.pointerEvents = 'none'), DEAF);
  const stop = () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(hear);
    window.clearTimeout(guard);
    halt();
    unfollow();
    strip.release();
    stage.remove();
    done();
  };
  // In case the frames stop (the app in the background): over in any case.
  const guard = window.setTimeout(stop, 1500);
  const drawn = (then: () => void) => {
    frame = requestAnimationFrame(() => (frame = requestAnimationFrame(then)));
  };

  // The next screen's copy once it is drawn (under the old one's): some of it only comes with its
  // first picture, like the title in a scrolled screen's bar.
  drawn(() => {
    const next = still(stage);
    // The one on top moves in or out, the other gives way under it, a little darker.
    const [over, under] = back ? [old, next] : [next, old];
    over.style.zIndex = '1';
    const dim = document.createElement('div');
    dim.className = 'page-dim';
    under.append(dim);

    const here = { transform: 'none', opacity: '1' };
    let aside = { transform: 'translateX(100%)', opacity: '1' };
    let away = { transform: 'translateX(-30%)', opacity: '1' };
    if (way === 'open') {
      over.style.transformOrigin = `${tap.x}px ${tap.y}px`;
      aside = { transform: stand(0.3), opacity: '1' };
      away = here;
    } else if (android) {
      aside = { transform: 'translateX(12%)', opacity: '0' };
      away = { transform: 'translateX(-12%)', opacity: '1' };
    }
    // Each from its first look to its last, when going on; back, the other way round.
    const parts: [el: HTMLElement, from: typeof here | { opacity: string }, to: typeof here | { opacity: string }][] = [
      [over, aside, here],
      [under, here, away],
      [dim, { opacity: '0' }, { opacity: '1' }],
    ];
    if (back) for (const part of parts) [part[1], part[2]] = [part[2], part[1]];
    for (const [el, from] of parts) Object.assign(el.style, from);
    unfollow = followFade(dim, back ? after : before, back ? before : after, strip.set);

    // Off once both are drawn: an animation's clock runs from the moment it is made.
    drawn(() => {
      for (const [el, , to] of parts) Object.assign(el.style, to);
      halt = glide(parts, MS[way], android ? EMPHASIZED : PUSH, stop);
      // Out of its icon it's there at once, not see-through all the way.
      if (way === 'open') over.animate([{ opacity: 0 }, { opacity: 1 }], 50);
    });
  });
  return stop;
}
