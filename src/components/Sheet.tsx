import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../i18n';
import { useLayer } from '../lib/layers';
import { useTopTint } from '../lib/useTopTint';
import BigButton from './BigButton';

interface Props {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  /** null: no close button, the sheet's own buttons all lead on (tapping outside, Escape and pulling down still close it). */
  closeLabel?: string | null;
  /** Always as tall as it may be (a list to search through: it doesn't shrink with fewer matches). */
  tall?: boolean;
  /** Always the same size in the same place, the keyboard simply over its lower end: for a sheet with
   *  its field at the top and one list under it (.sheet-list), which alone scrolls. It comes up from
   *  the bottom and goes back down, solid. */
  still?: boolean;
  /** Only its own buttons close it: not a tap outside, Escape, the back button or a pull. */
  locked?: boolean;
  /** A main button above the close one, always in reach (a choice to confirm). */
  action?: ReactNode;
}

/** How long a sheet takes to go back down (a fifth quicker than it comes up; ms, as in global.css:
 *  .slide-down). */
const OUT = 220;

/** How far down (of its height) or how fast (px/ms) a sheet has to be pulled to close. */
const PULL_CLOSE = 0.3;
const FLICK = 0.5;

/** Sheets open at once (a sheet over a sheet): the page stays locked until the last one has gone. */
let locks = 0;

/** Bottom sheet with one big close button. Tapping outside also closes it, and so does pulling it
 *  down (as the grabber on top says). It slides back down the way it came when it closes, its
 *  dimmed backdrop (and the strip under the clock) with it. */
export default function Sheet({ open, onClose, title, children, closeLabel = t('Got it'), tall, still, locked = false, action }: Props) {
  const dismiss = locked ? () => {} : onClose;
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  // The dimming, a layer of its own behind the sheet: it fades, the sheet itself never does (the
  // sheet inside a fading backdrop showed through while it came up).
  const dimmer = useRef<HTMLDivElement>(null);
  // Still on screen while it goes (then gone), what it showed kept as it was.
  const [shown, setShown] = useState(open);
  const last = useRef({ title, children, closeLabel, action });
  if (open) last.current = { title, children, closeLabel, action };
  useEffect(() => {
    if (open) {
      const el = box.current;
      if (el) {
        delete el.dataset.pulled;
        el.style.transition = el.style.transform = el.style.opacity = '';
      }
      return setShown(true);
    }
    // The keyboard goes down with it, not once it has gone.
    const typing = document.activeElement;
    if (typing instanceof HTMLElement && box.current?.contains(typing)) typing.blur();
    const id = window.setTimeout(() => setShown(false), OUT);
    return () => window.clearTimeout(id);
  }, [open]);
  // The backdrop dims in and out (global.css), the strip under the clock with it, frame by frame,
  // until the sheet has gone.
  useTopTint(dimmer, open || shown);
  useLayer(open, dismiss, box);

  // The page behind stands still while a sheet is open. Without this, a field in the sheet getting the
  // focus made iOS scroll the page underneath (the screen's header and rows slid into view behind the
  // dimmed sheet) while the sheet moved up, which looked like twitching.
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const { scrollX, scrollY } = window;
    if (!locks++) root.classList.add('sheet-open');
    const hold = () => {
      if (window.scrollX !== scrollX || window.scrollY !== scrollY) window.scrollTo(scrollX, scrollY);
    };
    window.addEventListener('scroll', hold);
    return () => {
      window.removeEventListener('scroll', hold);
      if (!--locks) root.classList.remove('sheet-open');
    };
  }, [open]);

  // The keyboard up (a field in the sheet): the sheet stands over it, in the part of the screen that
  // still shows, instead of being pushed under it or the page scrolling away beneath it.
  useEffect(() => {
    const vv = window.visualViewport;
    const el = backdrop.current;
    if (!open || !vv || !el) return;
    let frame = 0;
    const place = () => {
      frame = 0;
      const covered = window.innerHeight - vv.height > 1 || vv.offsetTop > 1;
      const list = still && el.querySelector<HTMLElement>('.sheet-list');
      if (list) return list.style.setProperty('--kb', covered ? `${Math.max(0, list.getBoundingClientRect().bottom - vv.offsetTop - vv.height)}px` : '0px');
      el.style.top = covered ? `${vv.offsetTop}px` : '';
      el.style.height = covered ? `${vv.height}px` : '';
      el.style.bottom = covered ? 'auto' : '';
      // The field being typed in stays in sight in the smaller sheet (its list scrolls, not the page).
      const field = document.activeElement;
      if (covered && field instanceof HTMLElement && el.contains(field)) field.scrollIntoView({ block: 'nearest' });
    };
    // Once a frame however often the keyboard's slide reports: no flicker of sizes in between.
    const fit = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    place();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
      // It closes from where it stands: put back here, it jumped down while it went.
    };
  }, [open, still]);

  // Pulled down by a finger (or the mouse on its top): it follows, the dim fading with it; let go far
  // enough down, or flicked, it closes from there, else it springs back. From the top (the grabber
  // and title) always; from the text only when scrolled to the top and pulled down, else it scrolls.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const el = box.current;
    const dim = dimmer.current;
    if (!open || !el || !dim) return;
    const scroller = () => el.querySelector('.sheet-list') ?? el.querySelector('.sheet-body');
    let at: { y: number; x: number; t: number; decided: boolean; dragging: boolean } | null = null;
    let dy = 0;
    let last = { y: 0, t: 0 };
    let speed = 0;
    const settle = () => {
      el.style.transition = 'transform 0.28s var(--ease-out)';
      dim.style.transition = 'opacity 0.28s linear';
      el.style.transform = '';
      dim.style.opacity = '';
      const done = () => {
        el.style.transition = '';
        dim.style.transition = '';
      };
      el.addEventListener('transitionend', done, { once: true });
    };
    const begin = (x: number, y: number, target: EventTarget | null) => {
      const t = target as Element | null;
      // Not from the close button at the bottom (it stays put), nor from a field.
      if (locked || t?.closest?.('input, textarea, select, .sheet-foot, [data-sheet-nodrag]')) return;
      at = { x, y, t: performance.now(), decided: false, dragging: false };
      dy = 0;
      last = { y, t: performance.now() };
      speed = 0;
    };
    // True while it's a pull (the caller then stops the page from scrolling).
    const move = (x: number, y: number, top: boolean) => {
      if (!at) return false;
      if (!at.decided) {
        const ddx = x - at.x;
        const ddy = y - at.y;
        const down = ddy > 0 && (top || (scroller()?.scrollTop ?? 0) <= 0);
        if (Math.max(Math.abs(ddx), Math.abs(ddy)) < 4) return down;
        at.decided = true;
        if (!down || Math.abs(ddx) > ddy) {
          at = null;
          return false;
        }
        at.dragging = true;
        at.y = y;
        el.style.transition = '';
        dim.style.transition = '';
      }
      dy = Math.max(0, y - at.y);
      const now = performance.now();
      speed = (y - last.y) / Math.max(1, now - last.t);
      last = { y, t: now };
      el.style.transform = `translateY(${dy}px)`;
      dim.style.opacity = String(Math.max(0, 1 - dy / Math.max(1, el.offsetHeight)));
      return true;
    };
    const end = () => {
      const was = at;
      at = null;
      if (!was?.dragging) return;
      // Far enough, or quick at the end, or a short quick pull all along: closed.
      const quick = speed > FLICK || (dy > 40 && dy / Math.max(1, performance.now() - was.t) > FLICK * 0.7);
      if (dy > el.offsetHeight * PULL_CLOSE || quick) {
        // Closes from where the finger let go: it carries on down and fades, the dim fades on from
        // how dark it is now (the closing animations would otherwise start over from the top).
        el.dataset.pulled = '';
        el.style.transition = 'transform 0.2s ease-in, opacity 0.2s ease-in';
        el.style.transform = still ? 'translateY(100vh)' : `translateY(${dy + 90}px)`;
        if (!still) el.style.opacity = '0';
        close.current();
      } else settle();
    };
    const fromTop = (t: EventTarget | null) => !!(t as Element | null)?.closest?.('.sheet-grabber, .sheet-title');
    let touchTop = false;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return (at = null);
      touchTop = fromTop(e.target);
      begin(e.touches[0].clientX, e.touches[0].clientY, e.target);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (move(e.touches[0].clientX, e.touches[0].clientY, touchTop) && e.cancelable) return e.preventDefault();
      // The keyboard up and nothing here to scroll: a drag would pan the screen over the keyboard's
      // picture and the sheet (which stands in what shows) would follow the finger anywhere. Not
      // from a text field (it keeps its own touch).
      const vv = window.visualViewport;
      const body = scroller();
      const typing = (e.target as Element | null)?.closest?.('input, textarea, select');
      if (vv && window.innerHeight - vv.height > 1 && !typing && body && body.scrollHeight <= body.clientHeight + 1 && e.cancelable) e.preventDefault();
    };
    // The mouse: from the top only (inside, a mouse selects and scrolls).
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !fromTop(e.target)) return;
      begin(e.clientX, e.clientY, e.target);
      const mv = (m: PointerEvent) => move(m.clientX, m.clientY, true);
      const up = () => {
        window.removeEventListener('pointermove', mv);
        window.removeEventListener('pointerup', up);
        end();
      };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up);
    };
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    el.addEventListener('pointerdown', onPointerDown);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
      el.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open, still, locked]);

  // Turned round half way (closed while still coming up, or opened again while going down): it
  // goes on from where it is instead of jumping to the start. Read off the screen as it is before
  // the change is drawn; only when it is on screen (a fresh one starts from the bottom).
  const was = useRef(open);
  const from = useRef<CSSProperties | undefined>(undefined);
  if (was.current !== open) {
    was.current = open;
    from.current =
      box.current && dimmer.current
        ? ({ '--sheet-from': getComputedStyle(box.current).transform, '--backdrop-from': getComputedStyle(dimmer.current).opacity } as CSSProperties)
        : undefined;
  }

  // A pull's own position stays only until the sheet turns (the animation then takes over from it).
  useLayoutEffect(() => {
    for (const el of [box.current, dimmer.current]) {
      // Pulled closed: it keeps the place the finger left it (see end()), going on down from there.
      if (!el || (el === box.current && el.dataset.pulled !== undefined && !open)) continue;
      el.style.transform = '';
      el.style.opacity = '';
      el.style.transition = '';
    }
  }, [open]);

  if (!open && !shown) return null;
  const leaving = !open;
  const view = last.current;
  // Outside the screen it is asked from: nothing in the game (a card in flight, a pile) can lie over it.
  return createPortal(
    <div className={`sheet-backdrop has-dim${leaving ? ' leaving' : ''}${still ? ' still' : ''}`} ref={backdrop} style={from.current} onClick={leaving ? undefined : dismiss}>
      <div className="sheet-dim" ref={dimmer} />
      <div
        ref={box}
        style={from.current}
        className={`sheet ${leaving ? 'slide-down' : 'slide-up'}${tall ? ' tall' : ''}`}
        role="dialog"
        aria-modal
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="sheet-grabber" style={locked ? { visibility: 'hidden' } : undefined} />
        <h2 className="sheet-title" id={titleId}>
          {view.title}
        </h2>
        <div className="sheet-body">{view.children}</div>
        {/* Always in reach: at the bottom, still while the text scrolls. */}
        <div className="sheet-foot">
          {view.action}
          {view.closeLabel !== null && (
            <BigButton variant="light" onClick={leaving ? undefined : onClose}>
              {view.closeLabel}
            </BigButton>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
