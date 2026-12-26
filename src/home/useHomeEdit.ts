import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject, type SyntheticEvent } from 'react';
import { flushSync } from 'react-dom';
import { buzz } from '../lib/fx';
import { useLayer } from '../lib/layers';
import { isWidget, moveTo } from './order';

/** Holding an app this long starts moving the apps (as on an iPhone). */
const HOLD = 480;
/** A finger moving this far is a move (before the hold: a swipe, not a hold; on a tap: not a tap). */
const SLOP = 10;
/** While the apps wiggle, a finger on an app that is this quick sideways flicks the page instead (ms):
 *  one that lands already moving. Taking an app along starts slower. */
const FLICK = 70;
/** Near the side of the screen while dragging: after a moment the next (or previous) page. */
const EDGE = 26;
const EDGE_WAIT = 550;
/** The app rests over another place this long before the apps make room (as on an iPhone: passing
 *  over apps on the way somewhere doesn't shuffle them). */
const DWELL = 220;
/** The apps making room, and the dragged one landing. */
const SLIDE = 320;
const LAND = 200;
const EASE = 'cubic-bezier(0.2, 0.85, 0.25, 1)';

const APP = '.os-grid.movable .app[data-id]';
/** What a finger can take along: an app or a widget (home/Widgets.tsx). */
const ITEM = `${APP}, .os-widget`;
/** Where the home screen itself shows between them: held there, they can be moved too. */
const EMPTY = '.sb-page, .sb-dots-bar, .la-glance, .la-widgets, .la-grid';

interface Press {
  id: string;
  app: HTMLElement;
  x: number;
  y: number;
  x0: number;
  y0: number;
  /** When the finger came down, and whether it is one (a quick sideways flick turns the page). */
  t0: number;
  touch: boolean;
  /** While wiggling, decided on the first few pixels: the app is moved, or the page flicked. */
  mode?: 'app' | 'flick';
  timer?: number;
  dragging: boolean;
  ghost?: HTMLElement;
  /** The ghost's place and size when lifted, and where the finger was then: it follows by a transform. */
  gx: number;
  gy: number;
  gw: number;
  gh: number;
  lx: number;
  ly: number;
  frame?: number;
  edge?: number;
  /** The order it would make let go here, and the timer to make it. */
  over?: string;
  dwell?: number;
}

/** The middle of the copy that follows the finger. */
export const middle = (p: { x: number; y: number; gx: number; gy: number; gw: number; gh: number; lx: number; ly: number }) => ({ x: p.gx + p.x - p.lx + p.gw / 2, y: p.gy + p.y - p.ly + p.gh / 2 });

/** Where an app really is in the grid (not where it is mid-slide): its slide doesn't count. */
const placeOf = (a: HTMLElement) => {
  const r = a.getBoundingClientRect();
  const slide = a.getAnimations()[0]?.effect;
  if (!slide || !(slide instanceof KeyframeEffect)) return r;
  // Mid-slide: the transform it has now, taken off.
  const m = new DOMMatrix(getComputedStyle(a).transform === 'none' ? undefined : getComputedStyle(a).transform);
  return new DOMRect(r.left - m.e, r.top - m.f, r.width, r.height);
};

/**
 * Whose place on the page showing an app with its middle at `at` is over: the nearest one's, so there
 * is no dead ground between them (the finger may hold the app at any corner). Past the last app it's the
 * last one's; under the page (the dock) nobody's. The app's own place counts too: over it, nothing moves.
 * Android's widgets, in rows of their own, go the same way.
 */
export function placeUnder(root: HTMLElement | null, at: { x: number; y: number }, among = APP): string | undefined {
  const cells = [...(root?.querySelectorAll<HTMLElement>(among) ?? [])]
    .map((a) => ({ id: a.dataset.id, r: placeOf(a) }))
    .filter(({ r }) => r.right > 0 && r.left < window.innerWidth)
    .map(({ id, r }) => ({ id, x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }));
  const last = cells.at(-1);
  const foot = root?.querySelectorAll<HTMLElement>('.os-grid.movable')[0]?.getBoundingClientRect().bottom ?? Infinity;
  if (!last || at.y > foot + last.h / 2) return undefined;
  const below = at.y - last.y;
  if (below > last.h * 0.6 || (at.x > last.x && below > last.h * -0.6)) return last.id;
  const far = (c: { x: number; y: number }) => Math.hypot(c.x - at.x, c.y - at.y);
  return cells.reduce((a, b) => (far(b) < far(a) ? b : a)).id;
}

/** The pages, when there are several (iPhone, home/Springboard.tsx). */
export interface Pager {
  /** The page showing, and the last one with apps (the App Library comes after). */
  page: () => number;
  last: () => number;
  go: (n: number) => void;
}

interface Options {
  /** The pages, when there are several: at the side of the screen the next one comes. */
  pager?: Pager;
  /** Where apps and widgets share a grid (iPhone): the order with `id` let go with its middle at `at`. */
  landing?: (id: string, at: { x: number; y: number }) => string[] | undefined;
  /** The "−" on a wiggling app or widget was tapped. */
  onRemove?: (id: string) => void;
  /** A widget was tapped while they wiggle. */
  onTap?: (id: string) => void;
}

/**
 * Moving the apps and widgets on the home screen, the phone's way: hold one, or the screen itself,
 * until they wiggle (each with a "−" to take it off), then drag; the others make room. At the side of the screen it goes to
 * the next page. Swiping the pages keeps them wiggling; a tap on an empty spot (or Done) ends it.
 * `ids` is the order; `onOrder` gets the new one.
 *
 * Everything that moves goes by transforms (the dragged copy, the apps making room, the landing),
 * once a frame at most: nothing on the page is laid out again while the finger moves.
 */
export function useHomeEdit(root: RefObject<HTMLElement | null>, ids: string[], onOrder: (ids: string[]) => void, { pager, landing, onRemove, onTap }: Options = {}) {
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(false);
  editingRef.current = editing;
  const idsRef = useRef(ids);
  idsRef.current = ids;
  const press = useRef<Press | null>(null);
  /** The finger on an empty spot: lifted again without moving, it was a tap (that ends the wiggling). */
  const tap = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  /** A finger resting on the screen itself, until they wiggle. */
  const rest = useRef<number>(undefined);
  /** After a hold or a drag the click that follows must not open the app. */
  const swallow = useRef(false);
  const before = useRef<Map<string, DOMRect> | null>(null);

  const apps = () => [...(root.current?.querySelectorAll<HTMLElement>(ITEM) ?? [])];

  // After a reorder the apps slide from where they were to their new place.
  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    const p = press.current;
    const list = apps();
    if (p?.dragging) list.find((a) => a.dataset.id === p.id)?.classList.add('lifted');
    if (!was) return;
    // All read first, then all moved: one layout, not one per app.
    const moves: [HTMLElement, number, number][] = [];
    for (const a of list) {
      if (p?.dragging && a.dataset.id === p.id) continue;
      const b = was.get(a.dataset.id!);
      if (!b) continue;
      a.getAnimations().forEach((x) => x.cancel());
      const r = a.getBoundingClientRect();
      const dx = b.left - r.left;
      const dy = b.top - r.top;
      // Moved to another page: it isn't seen sliding there.
      if ((dx || dy) && Math.abs(dx) < window.innerWidth / 2) moves.push([a, dx, dy]);
    }
    for (const [a, dx, dy] of moves) a.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: SLIDE, easing: EASE });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  const lift = (p: Press) => {
    const r = p.app.getBoundingClientRect();
    const ghost = p.app.cloneNode(true) as HTMLElement;
    ghost.classList.remove('returning', 'lifted');
    ghost.classList.add('app-ghost');
    ghost.removeAttribute('data-id');
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', transform: '', transition: '' });
    root.current?.append(ghost);
    p.app.classList.add('lifted');
    p.ghost = ghost;
    p.gx = r.left;
    p.gy = r.top;
    p.gw = r.width;
    p.gh = r.height;
    p.lx = p.x;
    p.ly = p.y;
    p.dragging = true;
    swallow.current = true;
    root.current?.classList.add('dragging');
    buzz(12);
  };

  /** Once a frame: the copy to the finger, the others making room, the page at the side. */
  const step = (p: Press) => {
    p.frame = undefined;
    if (press.current !== p || !p.dragging) return;
    if (p.ghost) p.ghost.style.transform = `translate3d(${p.x - p.lx}px, ${p.y - p.ly}px, 0)`;
    reorder(p);
    edge(p);
  };

  /** The finger is off: the app stays where it was let go (`place`), also without having rested there. */
  const drop = (place = true) => {
    const p = press.current;
    if (!p) return;
    const next = place && p.dragging && orderAt(p);
    // At once: the landing below needs the new places.
    if (next) flushSync(() => move(next));
    press.current = null;
    window.clearTimeout(p.timer);
    window.clearTimeout(p.edge);
    window.clearTimeout(p.dwell);
    if (p.frame) cancelAnimationFrame(p.frame);
    if (!p.dragging) return;
    root.current?.classList.remove('dragging');
    const home = apps().find((a) => a.dataset.id === p.id);
    const ghost = p.ghost;
    if (home && ghost) {
      // The app flies into its place, then is itself again.
      const r = placeOf(home);
      ghost.classList.add('landing');
      const fly = ghost.animate([{ transform: ghost.style.transform || 'none' }, { transform: `translate3d(${r.left - p.gx}px, ${r.top - p.gy}px, 0)` }], {
        duration: LAND,
        easing: EASE,
        fill: 'forwards',
      });
      let done = false;
      const land = () => {
        if (done) return;
        done = true;
        ghost.remove();
        home.classList.remove('lifted');
      };
      fly.onfinish = land;
      window.setTimeout(land, LAND + 120);
    } else {
      ghost?.remove();
      root.current?.querySelectorAll('.lifted').forEach((a) => a.classList.remove('lifted'));
    }
  };

  /** The order with the dragged one let go where it is now; over nobody's place, none. */
  const orderAt = (p: Press) => {
    if (landing) return landing(p.id, middle(p));
    const list = idsRef.current;
    const key = placeUnder(root.current, middle(p), isWidget(p.id) ? '.os-widget' : APP);
    const from = list.indexOf(p.id);
    const to = key ? list.indexOf(key) : -1;
    return from < 0 || to < 0 ? undefined : moveTo(list, from, to);
  };

  /** The dragged one goes to its new place; the others make room. */
  const move = (next: string[]) => {
    if (next.join() === idsRef.current.join()) return;
    before.current = new Map(apps().map((a) => [a.dataset.id!, a.getBoundingClientRect()]));
    onOrder(next);
  };

  /** Resting over another place: after a moment the others make room there. */
  const reorder = (p: Press) => {
    const next = orderAt(p);
    const key = next?.join();
    if (key === p.over) return;
    p.over = key;
    window.clearTimeout(p.dwell);
    p.dwell = next && window.setTimeout(() => press.current === p && p.dragging && move(next), DWELL);
  };

  /** At the side of the screen: after a moment, the page there. */
  const edge = (p: Press) => {
    if (!pager) return;
    const dir = p.x < EDGE ? -1 : p.x > window.innerWidth - EDGE ? 1 : 0;
    if (!dir) {
      window.clearTimeout(p.edge);
      p.edge = undefined;
      return;
    }
    if (p.edge) return;
    p.edge = window.setTimeout(() => {
      p.edge = undefined;
      // Only as far as the pages with apps (not into the App Library).
      const now = pager.page();
      const next = Math.max(0, Math.min(pager.last(), now + dir));
      if (next !== now) {
        pager.go(next);
        buzz(6);
      }
      if (press.current === p) edge(p);
    }, EDGE_WAIT);
  };

  /**
   * While wiggling, a finger on an app that goes quickly sideways is turning the page; anything
   * else moves the app. Decided once, on the first few pixels (before the browser would scroll).
   */
  const decide = (p: Press, x: number, y: number) => {
    if (!p.mode && Math.hypot(x - p.x0, y - p.y0) >= 4) {
      const flick = !!pager && p.touch && Date.now() - p.t0 < FLICK && Math.abs(x - p.x0) >= Math.abs(y - p.y0);
      p.mode = flick ? 'flick' : 'app';
    }
    return p.mode;
  };

  // While an app is dragged the page must not scroll (only a listener that isn't passive can stop
  // it), and the long press mustn't open a menu. While wiggling, a finger on an app is the app's,
  // unless it flicks sideways: then the pages turn as usual.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const stop = (e: TouchEvent) => {
      const p = press.current;
      if (!p) return;
      if (p.dragging) return e.preventDefault();
      if (!editingRef.current) return;
      const t = e.touches[0];
      if (t && decide(p, t.clientX, t.clientY) === 'app') e.preventDefault();
    };
    const menu = (e: Event) => {
      if ((e.target as Element).closest?.(ITEM)) e.preventDefault();
    };
    el.addEventListener('touchmove', stop, { passive: false });
    el.addEventListener('contextmenu', menu);
    return () => {
      el.removeEventListener('touchmove', stop);
      el.removeEventListener('contextmenu', menu);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root]);

  useLayer(editing, () => setEditing(false));

  // Leaving home mid-drag: nothing left floating.
  useEffect(
    () => () => {
      window.clearTimeout(rest.current);
      drop(false);
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const onPointerDown = (e: ReactPointerEvent) => {
    // A new touch: whatever the last one left to swallow is over.
    swallow.current = false;
    tap.current = { x: e.clientX, y: e.clientY, moved: false };
    window.clearTimeout(rest.current);
    if (e.button > 0) return;
    const target = e.target as Element;
    const app = target.closest<HTMLElement>(ITEM);
    if (!app) {
      if (editingRef.current || !(target === root.current || target.closest(EMPTY)) || target.closest('.sb-library, button')) return;
      rest.current = window.setTimeout(() => {
        // Lifted again, this finger was no tap: it goes on.
        tap.current = null;
        swallow.current = true;
        setEditing(true);
        buzz(12);
      }, HOLD);
      return;
    }
    const p: Press = {
      id: app.dataset.id!,
      app,
      x: e.clientX,
      y: e.clientY,
      x0: e.clientX,
      y0: e.clientY,
      t0: Date.now(),
      touch: e.pointerType !== 'mouse',
      dragging: false,
      gx: 0,
      gy: 0,
      gw: 0,
      gh: 0,
      lx: 0,
      ly: 0,
    };
    press.current = p;
    if (editingRef.current) return;
    p.timer = window.setTimeout(() => {
      if (press.current !== p) return;
      setEditing(true);
      lift(p);
    }, HOLD);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const t = tap.current;
    if (t && !t.moved && Math.hypot(e.clientX - t.x, e.clientY - t.y) >= SLOP) {
      t.moved = true;
      window.clearTimeout(rest.current);
    }
    const p = press.current;
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;
    if (!p.dragging) {
      if (Math.hypot(p.x - p.x0, p.y - p.y0) < SLOP) return;
      // Before the hold: a swipe, not a hold. Wiggling: a quick sideways flick turns the page.
      if (!editingRef.current || decide(p, p.x, p.y) === 'flick') {
        window.clearTimeout(p.timer);
        press.current = null;
        return;
      }
      lift(p);
      // Held where it was taken, not where the finger has got to by now.
      p.lx = p.x0;
      p.ly = p.y0;
    }
    p.frame ??= requestAnimationFrame(() => step(p));
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    const t = tap.current;
    tap.current = null;
    window.clearTimeout(rest.current);
    if (press.current) return drop();
    // Wiggling: only a tap on an empty spot ends it (not a swipe through the pages).
    if (editingRef.current && t && !t.moved && !(e.target as Element).closest('.app, .os-widget, .os-edit')) {
      swallow.current = true;
      setEditing(false);
    }
  };

  /** The browser took the touch (the pages turning): a drag ends, the wiggling goes on. */
  const onPointerCancel = () => {
    tap.current = null;
    window.clearTimeout(rest.current);
    drop();
  };

  /** While editing (and right after a hold), taps don't open anything; Done, the plus and the "−" still work. */
  const onClickCapture = (e: SyntheticEvent) => {
    const target = e.target as Element;
    const held = swallow.current;
    swallow.current = false;
    if (target.closest('.os-edit')) return;
    if (held || editingRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
    const id = editingRef.current && target.closest<HTMLElement>(ITEM)?.dataset.id;
    if (!id) return;
    if (target.closest('.app-x')) onRemove?.(id);
    else if (!held) onTap?.(id);
  };

  return {
    editing,
    /** A finger is on an app that it holds or moves: not a swipe through the pages. */
    holds: () => !!press.current && (press.current.dragging || press.current.mode === 'app'),
    done: () => setEditing(false),
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onClickCapture },
  };
}
