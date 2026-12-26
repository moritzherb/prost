import { reducedMotion } from './cardFly';
import { detectPlatform } from './platform';
import { load, save } from './storage';

/*
 * The on-screen keyboard (a text field has the focus). Only the keyboard comes and goes: it lies over
 * the lower part of the screen, and whatever is fixed on that screen (a title and its back button, a
 * main button, a sheet) stays exactly where it is, in reach of no finger.
 *
 * Phones do the opposite on their own. An iPhone pans the whole picture under its keyboard, bars and
 * sheets with it, to show the field and then along with every drag; Android's app makes the window
 * smaller. So while a field has the focus (`html.kb-open`, global.css):
 *
 * - the page scrolls inside itself (#root, as tall as the window was, see lib/appHeight.ts) instead of
 *   the window: bars stuck to its edges have nothing to leave with. It starts where the window was.
 * - a drag only scrolls what scrolls anyway; anywhere else it does nothing. In a game the page itself
 *   stands still for it too, also a long one: only a list in it scrolls. A picture panned all the same
 *   is put back.
 * - a field the keyboard covers is lifted by scrolling the box it is in, just far enough. That box gets
 *   as much room at its end as the keyboard takes (`--kb`), so its last lines can be reached.
 * - a sheet keeps the size it had.
 *
 * A box of its own over the page (`[data-lift]`: a note in the middle, a search along an edge) goes up as
 * far as the keyboard needs, and back with it; the page under it isn't moved for the field.
 *
 * Around a field inside `[data-still]` nothing scrolls at all: it stands so high on its screen that the
 * keyboard never covers it, or in such a box.
 *
 * The app has no bar over the keyboard, so its own key is the only way to close it: every field has an
 * `enterKeyHint`, and Enter closes the keyboard unless the field does something of its own with it.
 */
export const isField = (el: Element | null) =>
  (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'file', 'color'].includes(el.type)) ||
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLElement && el.isContentEditable);

/** Enter in it sends its form (in a field of several lines it would only break the line). */
const sends = (el: HTMLInputElement | HTMLTextAreaElement) => !!el.form && el.tagName !== 'TEXTAREA';

/** Whether this key press closes the keyboard: Enter, where it doesn't send a form or do the field's own thing. */
export const closesKeyboard = (e: KeyboardEvent, el: HTMLInputElement | HTMLTextAreaElement) =>
  e.key === 'Enter' && !e.defaultPrevented && !e.isComposing && (!sends(el) || !el.value.trim());

/** Room between a field and the keyboard under it, px. */
const GAP = 16;
/** Lists whose field stands outside them (a search, the crew): their last rows have to come up too. */
const LISTS = '.sheet-list, .lib-search-list, .la-drawer-grid, .os-search-body';

const html = () => document.documentElement;
const page = () => document.getElementById('root');
const writing = () => html().classList.contains('kb-open');
/** Zoomed in with two fingers: the picture is the person's to move. */
const zoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;

/** How high this phone's keyboard was the last time (also before the app was closed), px; until it has been seen, a good guess. */
let height = Number(load<unknown>('keyboard-height', 0)) || 0;
/** When a finger last left the screen: a field focused right after brings up the keyboard. */
let tapped = 0;
/** The boxes given room at their end, and the sheets held at their size, until the keyboard goes. */
const roomy = new Set<HTMLElement>();
const sheets = new Set<HTMLElement>();
/** The box of its own that is up, and by how much, px. */
let lifted: { box: HTMLElement; by: number } | null = null;

/** Where the keyboard starts, from the top of the screen (its end when there is none). */
function keyboardTop() {
  const full = parseFloat(html().style.getPropertyValue('--app-h')) || window.innerHeight;
  const left = window.visualViewport?.height ?? full;
  // Less is a browser's own bar coming or going, or the strip above a real keyboard.
  if (full - left > 100) {
    if (height !== full - left) save('keyboard-height', (height = full - left));
    return left;
  }
  if (Date.now() - tapped > 1000) return full;
  // Of iPhones: 45 % of a short one, never more than about 340 px.
  return full - (height || (window.innerWidth > full ? full * 0.6 : Math.min(340, full * 0.45)));
}

/** The box a field is scrolled in; none when it is on a layer that stands still. */
function boxOf(el: HTMLElement) {
  for (let n = el.parentElement; n; n = n.parentElement) {
    const css = getComputedStyle(n);
    if (css.overflowY === 'auto' || css.overflowY === 'scroll') return n;
    if (css.position === 'fixed') return null;
  }
  return null;
}

/** A box of its own, up as far as the keyboard makes it, but not under the bar (its layer's padding). */
function lift(box: HTMLElement, edge: number) {
  // (Its place in the layer, not where it is on its way there.)
  const by = Math.max(0, Math.min(box.offsetTop + box.offsetHeight + GAP - edge, box.offsetTop - (parseFloat(getComputedStyle(box.parentElement!).paddingTop) || 0)));
  // The first keyboard's height was a guess, rather too high: a box in the middle stays there instead of
  // coming down again. A bar on the keyboard goes with it.
  if (by && lifted?.box === box && by < lifted.by && box.closest('[data-still]')) return;
  box.style.transform = by ? `translateY(-${by}px)` : '';
  lifted = { box, by };
}

/** As much room at a box's end as the keyboard takes, so its last lines can come up over it. */
function giveRoom(box: HTMLElement, edge: number) {
  box.style.setProperty('--kb', `${Math.max(0, box.getBoundingClientRect().bottom - edge)}px`);
  roomy.add(box);
}

/**
 * Something just added at the end of a list (a player in the crew window): the list, and nothing else, goes
 * up as far as that needs, also around a field where nothing scrolls. In sight already, nothing moves.
 */
export function showOverKeyboard(el: HTMLElement, list: HTMLElement) {
  const edge = writing() ? keyboardTop() : Infinity;
  const under = el.getBoundingClientRect().bottom - Math.min(edge - GAP, list.getBoundingClientRect().bottom);
  if (under <= 0) return;
  if (edge < Infinity) giveRoom(list, edge);
  list.scrollBy({ top: under, behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/** Everything in its place for the keyboard as it is now (see the top). */
function fit() {
  if (!writing()) return;
  const el = document.activeElement as HTMLElement;
  // Gone together with its screen: no focusout tells.
  if (!isField(el)) return release();
  const edge = keyboardTop();
  const own = el.closest<HTMLElement>('[data-lift]');
  if (own) lift(own, edge);
  if (el.closest('[data-still]')) return;
  document.querySelectorAll<HTMLElement>(LISTS).forEach((list) => giveRoom(list, edge));
  // A search over the page: what it finds has to come up over the keyboard.
  if (own) return giveRoom(page()!, edge);
  const box = boxOf(el);
  if (!box) return;
  const at = el.getBoundingClientRect();
  const under = at.bottom + GAP - edge;
  // One that fits the screen, its field in sight, gets none: it stands still.
  if (under > 0 || roomy.has(box) || box.scrollHeight > box.clientHeight + 1) giveRoom(box, edge);
  const head = (box.querySelector('.screen-head, .top-bar')?.getBoundingClientRect() ?? { bottom: box.getBoundingClientRect().top }).bottom;
  const over = at.top - GAP - head;
  const by = under > 0 ? Math.min(under, Math.max(0, over)) : Math.min(0, over);
  if (by) box.scrollBy({ top: by, behavior: reducedMotion() ? 'auto' : 'smooth' });
}

function begin(el: HTMLElement) {
  if (!writing()) {
    const y = window.scrollY;
    html().classList.add('kb-open');
    const box = page();
    if (box) box.scrollTop = y;
    // Only while writing: a listener that may stop the scrolling slows it down everywhere.
    document.addEventListener('touchmove', hold, { passive: false });
  }
  const sheet = el.closest<HTMLElement>('.sheet');
  if (sheet && !sheets.has(sheet)) {
    sheets.add(sheet);
    // To the fraction: rounded, it moved by half a pixel.
    sheet.style.height = getComputedStyle(sheet).height;
    sheet.style.maxHeight = 'none';
  }
  fit();
}

function release() {
  if (!writing()) return;
  const y = page()?.scrollTop ?? 0;
  html().classList.remove('kb-open');
  document.removeEventListener('touchmove', hold);
  for (const box of roomy) box.style.removeProperty('--kb');
  roomy.clear();
  for (const sheet of sheets) sheet.style.height = sheet.style.maxHeight = '';
  sheets.clear();
  if (lifted) lifted.box.style.transform = '';
  lifted = null;
  window.scrollTo(0, y);
}

/** The keyboard away and the page the window's again, at once: a screen about to go (lib/router.ts). */
export function endTyping() {
  const el = document.activeElement;
  if (isField(el)) (el as HTMLElement).blur();
  release();
}

/** The touch under way: where it began, whether it has moved, and whether it scrolls something. */
let touch = { x: 0, y: 0, t: 0, moved: false, scrolls: null as boolean | null };

function hold(e: TouchEvent) {
  if (zoomed()) return;
  touch.scrolls ??= scrollsWith(e);
  if (!touch.scrolls && e.cancelable) e.preventDefault();
}

/** Whether the drag that just began has something to scroll its way (or is a slider's). */
function scrollsWith(e: TouchEvent) {
  const from = e.target as HTMLElement;
  if (from instanceof HTMLInputElement && from.type === 'range') return true;
  if (document.activeElement?.closest('[data-still]')) return false;
  const sideways = Math.abs(e.touches[0].clientX - touch.x) > Math.abs(e.touches[0].clientY - touch.y);
  for (let n: HTMLElement | null = from; n && n !== document.body; n = n.parentElement) {
    if (n === page() && document.activeElement?.closest('.play-screen')) return false;
    const css = getComputedStyle(n);
    const goes = sideways ? css.overflowX : css.overflowY;
    const more = sideways ? n.scrollWidth - n.clientWidth : n.scrollHeight - n.clientHeight;
    if ((goes === 'auto' || goes === 'scroll') && more > 1) return true;
  }
  return false;
}

export function watchKeyboard() {
  const putBack = () => {
    if (writing() && !zoomed() && (window.scrollY || window.visualViewport?.offsetTop)) window.scrollTo(0, 0);
  };
  window.addEventListener('scroll', putBack);
  window.visualViewport?.addEventListener('scroll', putBack);
  // Once a frame, however often the keyboard's slide reports.
  let frame = 0;
  window.visualViewport?.addEventListener('resize', () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  });
  document.addEventListener(
    'touchstart',
    (e) => {
      touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), moved: false, scrolls: null };
    },
    { passive: true },
  );
  document.addEventListener('touchmove', () => (touch.moved = true), { passive: true });
  // An iPhone slides the whole picture to put a tapped field in the middle over its keyboard, also one
  // in plain sight, and put back (`putBack`) the page jumped. So a field is given the focus here instead:
  // `preventScroll` leaves the lifting, where the keyboard covers it, to fit().
  document.addEventListener(
    'touchend',
    (e) => {
      tapped = Date.now();
      const on = e.target as HTMLElement;
      // A tap beside the line, on the label around it, chooses the field too (a button in it is a button).
      const el = (isField(on) ? on : (on.closest('label, button') as HTMLLabelElement | null)?.control) as HTMLInputElement;
      if (!isField(el) || el === document.activeElement || el.disabled || touch.moved || tapped - touch.t > 500 || detectPlatform() !== 'ios') return;
      e.preventDefault();
      el.focus({ preventScroll: true });
      // Behind what is there already, as a tap on it would (an e-mail field has no say in it).
      if (el.selectionEnd != null) el.setSelectionRange(el.value.length, el.value.length);
    },
    { passive: false },
  );
  document.addEventListener('focusin', (e) => {
    if (isField(e.target as Element)) begin(e.target as HTMLElement);
  });
  document.addEventListener('focusout', () => {
    // Moving to the next field keeps it: decide once the focus has landed.
    window.setTimeout(() => {
      if (!isField(document.activeElement)) release();
    }, 60);
  });
  document.addEventListener('keydown', (e) => {
    const el = e.target as HTMLInputElement;
    if (!isField(el) || !closesKeyboard(e, el)) return;
    // No line break in a field of several lines.
    if (!sends(el)) e.preventDefault();
    el.blur();
  });
}
