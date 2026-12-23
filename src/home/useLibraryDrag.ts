import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject, type SyntheticEvent } from 'react';
import { buzz } from '../lib/fx';
import type { Pager } from './useHomeEdit';

/** Holding an app in the App Library this long lifts it out (as moving apps on home, useHomeEdit). */
const HOLD = 480;
/** A finger moving this far before the hold is scrolling the library, not holding. */
const SLOP = 10;
/** Near the left side while dragging: after a moment the page before (the home pages). */
const EDGE = 26;
const EDGE_WAIT = 550;
const BACK = 200;
const EASE = 'cubic-bezier(0.2, 0.85, 0.25, 1)';

interface Drag {
  id: string;
  app: HTMLElement;
  x: number;
  y: number;
  timer?: number;
  ghost?: HTMLElement;
  /** Where the copy started and where the finger was then: it follows by a transform. */
  gx: number;
  gy: number;
  lx: number;
  ly: number;
  edge?: number;
  frame?: number;
}

/**
 * Where an app dropped on a home page goes: after the app under the finger (or, on an empty spot,
 * after the last app on that page or on the pages before it). Null: first of all.
 * `pages` are the home pages' app ids, in order.
 */
export function dropAfter(pages: string[][], page: number, under: string | null, id: string): string | null {
  const before = pages.slice(0, page + 1).flat().filter((x) => x !== id);
  if (under && under !== id && before.includes(under)) return under;
  return before.at(-1) ?? null;
}

/**
 * Taking an app out of the App Library onto a home page, the iPhone's way as near as a web page
 * gets: hold it until it lifts, drag it to the left side of the screen and the home pages come,
 * let go over a page and it's put there. Let go over the library and it goes back.
 */
export function useLibraryDrag(root: RefObject<HTMLElement | null>, pager: Pager, onAdd: ((id: string, after: string | null) => void) | undefined) {
  const drag = useRef<Drag | null>(null);
  const swallow = useRef(false);

  const homeApps = () => [...(root.current?.querySelectorAll<HTMLElement>('.os-grid.movable') ?? [])].map((g) => [...g.querySelectorAll<HTMLElement>('.app[data-id]')]);

  const lift = (d: Drag) => {
    const r = d.app.getBoundingClientRect();
    const ghost = d.app.cloneNode(true) as HTMLElement;
    ghost.classList.add('app-ghost');
    ghost.removeAttribute('data-id');
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px` });
    root.current?.append(ghost);
    Object.assign(d, { ghost, gx: r.left, gy: r.top, lx: d.x, ly: d.y });
    swallow.current = true;
    root.current?.classList.add('dragging');
    buzz(12);
  };

  /** At the left side: after a moment the page before, again and again (only back to the home pages). */
  const edge = (d: Drag) => {
    const dir = d.x < EDGE ? -1 : 0;
    if (!dir) {
      window.clearTimeout(d.edge);
      d.edge = undefined;
      return;
    }
    if (d.edge) return;
    d.edge = window.setTimeout(() => {
      d.edge = undefined;
      const now = pager.page();
      if (now > 0) {
        pager.go(now - 1);
        buzz(6);
      }
      if (drag.current === d) edge(d);
    }, EDGE_WAIT);
  };

  const step = (d: Drag) => {
    d.frame = undefined;
    if (drag.current !== d || !d.ghost) return;
    d.ghost.style.transform = `translate3d(${d.x - d.lx}px, ${d.y - d.ly}px, 0)`;
    edge(d);
  };

  const end = (cancel: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    window.clearTimeout(d.timer);
    window.clearTimeout(d.edge);
    if (d.frame) cancelAnimationFrame(d.frame);
    const ghost = d.ghost;
    if (!ghost) return;
    root.current?.classList.remove('dragging');
    const page = pager.page();
    if (!cancel && page <= pager.last() && onAdd) {
      const pages = homeApps().map((list) => list.map((a) => a.dataset.id!));
      const under = homeApps()
        .flat()
        .find((a) => {
          const r = a.getBoundingClientRect();
          return d.x >= r.left && d.x <= r.right && d.y >= r.top && d.y <= r.bottom;
        });
      ghost.remove();
      buzz(10);
      onAdd(d.id, dropAfter(pages, page, under?.dataset.id ?? null, d.id));
      return;
    }
    // Back where it came from.
    const fly = ghost.animate([{ transform: ghost.style.transform || 'none' }, { transform: 'none' }], { duration: BACK, easing: EASE, fill: 'forwards' });
    fly.onfinish = () => ghost.remove();
    window.setTimeout(() => ghost.remove(), BACK + 120);
  };

  // While an app is lifted the library must not scroll under the finger (only a listener that isn't
  // passive can stop it), and the long press mustn't open the phone's menu.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const stop = (e: TouchEvent) => {
      if (drag.current?.ghost) e.preventDefault();
    };
    const menu = (e: Event) => {
      if ((e.target as Element).closest?.('.sb-library .app')) e.preventDefault();
    };
    el.addEventListener('touchmove', stop, { passive: false });
    el.addEventListener('contextmenu', menu);
    return () => {
      el.removeEventListener('touchmove', stop);
      el.removeEventListener('contextmenu', menu);
    };
  }, [root]);

  return {
    /** An app is lifted out of the library: not a swipe through the pages. */
    holds: () => !!drag.current?.ghost,
    handlers: {
      onPointerDown: (e: ReactPointerEvent) => {
        const app = (e.target as Element).closest<HTMLElement>('.app[data-id]');
        if (!app || !onAdd || e.button > 0) return;
        swallow.current = false;
        const d: Drag = { id: app.dataset.id!, app, x: e.clientX, y: e.clientY, gx: 0, gy: 0, lx: 0, ly: 0 };
        d.timer = window.setTimeout(() => drag.current === d && lift(d), HOLD);
        drag.current = d;
      },
      onPointerMove: (e: ReactPointerEvent) => {
        const d = drag.current;
        if (!d) return;
        if (!d.ghost) {
          if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > SLOP) end(true);
          return;
        }
        d.x = e.clientX;
        d.y = e.clientY;
        if (!d.frame) d.frame = requestAnimationFrame(() => step(d));
      },
      onPointerUp: () => end(false),
      onPointerCancel: () => end(true),
      // A hold isn't a tap: the game doesn't open.
      onClickCapture: (e: SyntheticEvent) => {
        if (!swallow.current) return;
        swallow.current = false;
        e.stopPropagation();
        e.preventDefault();
      },
    },
  };
}
