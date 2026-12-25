import {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type TouchEvent as ReactTouchEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { SearchIcon } from '../components/Icons';
import Tap from '../components/Tap';
import { CATEGORIES, type Category, type GameDefinition } from '../games/types';
import { t } from '../i18n';
import type { Player } from '../state/AppState';
import { reducedMotion } from '../lib/cardFly';
import { atEdge } from '../lib/router';
import { useLayer } from '../lib/layers';
import { EASE, glide } from '../lib/tween';
import { useTopTint } from '../lib/useTopTint';
import { GameApp, GameGlyph, IconArt } from './AppIcon';
import { useHomeEdit, type Pager } from './useHomeEdit';
import { useRows } from './useRows';
import { GAMES } from '../games/registry';
import LibrarySearch from './LibrarySearch';
import { useLibraryDrag } from './useLibraryDrag';
import { usePassPanel } from './PassPanel';
import { CrewWidget, LastWidget } from './Widgets';

export interface HomeProps {
  players: Player[];
  recent: GameDefinition[];
  /** The game just closed, to let its icon settle back. */
  returning: string | null;
  /** The four apps in the dock. */
  dock: ReactNode;
  /** Open the search; `pulledBy`: home was pulled down, its field is already there (this far below its place). */
  onSearch: (pulledBy?: number) => void;
  onShuffle: () => void;
  /** The wallpaper (lib/wallpaper.ts). */
  wall: { background?: string; photo: boolean };
  /** The games in the order the user arranged them, and how to keep a new order. */
  games: GameDefinition[];
  onOrder: (ids: string[]) => void;
  /** The "−" on a wiggling app: take it off the home screen (after asking). */
  onRemove: (id: string) => void;
  /** Android, from all games: put one back on the home screen, after the one given (or first). */
  onAdd?: (id: string, after: string | null) => void;
  /** Android: the games that fit on the home screen now (the rest only in all games). */
  onVisible?: (ids: string[]) => void;
}

/** How far to pull home down before the search opens (px), and how much the finger's way counts. */
const PULL = 70;
const GIVE = 0.8;
/** The App Library's bar pulled down: how much of the finger's way it goes, how far at most, and from
 *  where on letting go opens its search (px). */
const LIB_GIVE = 0.55;
const LIB_MAX = 90;
const LIB_PULL = 30;
/** A finger this far sideways (more than up or down) is turning the page. */
const TURN = 10;
/** The pages count as standing still after this long without moving (ms). */
const STILL = 120;
/** An iPhone's browser, by something only it has. */
const IPHONE = typeof CSS !== 'undefined' && CSS.supports('-webkit-touch-callout', 'none');
/** A finger down for longer than this isn't flicking (ms). */
const FLICK = 150;
/** Let go past this share of the width, or this fast (px/ms), and the next page comes. */
const PAST = 0.25;
const FAST = 0.3;

/** A page's height for its rows: less the room for the dots under them and the grid's top (10 px, in pop.css). */
const pageRoom = (grid: HTMLElement) => {
  const page = grid.closest<HTMLElement>('.sb-page')!;
  return page.clientHeight - parseFloat(getComputedStyle(page).paddingBottom) - 10;
};

/** The page home showed last (-1: the App Library): back from a game or any other screen, it shows again. */
let lastPage = 0;

/**
 * The iPhone home screen: the crew and the last game as widgets, the games under them in as many
 * rows as the phone has room for, the rest on the next page and the App Library last. Above the
 * dock, the page dots. Pulling home down brings the search, as on an iPhone: its field comes down
 * from the top with the finger.
 *
 * The pages are the phone's own scrolling: a script that moves them gets 30 pictures a second in
 * Low Power Mode, the phone itself doesn't. A swipe turns one page, counted from the one the last
 * swipe was going to. The phone counts from where the finger lets go, which is the same for a swipe
 * from a standing page, but not for one before the last had settled. So on the way to a page the
 * iPhone may stop only at the two beside it (`ahead`): whichever way the next swipe goes, it is right.
 * An iPhone remembers the page it stands on by its number in the list of stops, and after a change
 * of that list jumps to whatever has the number now. So the list changes only while the pages move,
 * or with snapping off (`there`). Where the phone doesn't scroll (a finger gone before it could, one
 * from the very side of the screen, or while the apps wiggle), the app moves the pages (`slide`).
 */
export default function Springboard({ players, recent, returning, dock, wall, onSearch, onShuffle, games, onOrder, onRemove, onAdd }: HomeProps) {
  const grid = useRef<HTMLDivElement>(null);
  // One grid on every page, as on an iPhone; the widgets have the place of its top two rows.
  const fit = useRows(grid, pageRoom);
  const first = Math.max(1, fit.rows - 2) * 4;
  const more = fit.rows * 4;
  const pages = [games.slice(0, first)];
  for (let i = first; i < games.length; i += more) pages.push(games.slice(i, i + more));
  const count = pages.length + 1;

  const viewport = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  // Back from a game or a screen (settings, the crew, the back swipe): the page it was left from
  // (the second, the App Library) again, not the first.
  const want = useRef(lastPage);
  const [page, setPage] = useState(() => Math.max(0, want.current));
  /** The App Library's search open: its bar comes from this far below its place (null: closed). */
  const [libSearch, setLibSearch] = useState<number | null>(null);
  const lib = useRef<HTMLElement>(null);
  const libPulled = useRef(0);
  const pageRef = useRef(page);
  const countRef = useRef(count);
  countRef.current = count;
  useEffect(
    () => () => {
      lastPage = pageRef.current === countRef.current - 1 ? -1 : pageRef.current;
    },
    [],
  );

  // The first page and the one that shows are drawn at once, the others when home has come in (lib/intro.ts)
  // or a finger comes down: all in one go took twice as long, and home came back that much later.
  const [all, setAll] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => startTransition(() => setAll(true)), 700);
    return () => window.clearTimeout(id);
  }, []);
  const drawn = (i: number) => all || i === 0 || i === (want.current === -1 ? count - 1 : want.current);

  /** The finger on the pages, what it is doing there. */
  const swipe = useRef<{ x: number; y: number; mode?: 'page' | 'own' | 'pull' | 'lib' | 'none'; dx: number; dy: number; /** Where the pages were when a script took over. */ from?: number; /** The phone has taken the finger. */ taken?: boolean; /** And moves the pages with it. */ rides?: boolean; /** When it came down. */ t0: number; lib: boolean; libTop: boolean; trail: [number, number][] } | null>(null);
  /** A finger is down: the page it started from stays the one its swipe counts from. */
  const touching = useRef(false);
  /** The page the pages are on their way to; null once there. */
  const aim = useRef<number | null>(null);
  /** How far they still were from it (in pages), with the phone moving them; null: it isn't. */
  const left = useRef<number | null>(null);
  const still = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(still.current), []);
  /** The phone may stop only at these pages; without any, at every one. */
  const stops = (...at: number[]) => ([...(viewport.current?.children ?? [])] as HTMLElement[]).forEach((p, i) => (p.style.scrollSnapAlign = !at.length || at.includes(i) ? '' : 'none'));
  /** On the way to page `n`, for a swipe that comes before it stands: the pages beside it (at either
   *  end also itself). Other browsers than the iPhone's look at the list once more on arriving, so
   *  there it is the page itself, and a next swipe is put right under way (`steer`). */
  const ahead = (n: number) => (IPHONE ? stops(Math.max(0, n - 1), Math.min(countRef.current - 1, n + 1)) : stops(n));
  const where = (el: HTMLElement) => el.scrollLeft / Math.max(1, el.clientWidth);
  const arrive = useCallback((n: number) => {
    pageRef.current = n;
    want.current = n === countRef.current - 1 ? -1 : n;
    setPage(n);
    // Left of the first is the Season Pass, so nothing gives there.
    if (viewport.current) viewport.current.style.overscrollBehaviorX = n ? '' : 'none';
  }, []);
  /** The page stands: the phone may stop at every one again. */
  const there = () => {
    const el = viewport.current;
    aim.current = left.current = null;
    if (!el) return;
    if (IPHONE) {
      el.style.scrollSnapType = 'none';
      void el.offsetWidth; // (Seen by the phone as off, not as a changed list.)
    }
    stops();
    Object.assign(el.style, { scrollSnapType: '', overflowX: '' });
  };
  /** The app moves the pages now. The browser's own way to its page may go on underneath (not on an
   *  iPhone when the app sends them), and took them back there afterwards: so no scrolling by it until then. */
  const seize = () => {
    if (left.current !== null && viewport.current) viewport.current.style.overflowX = 'hidden';
    left.current = null;
  };
  /** The app sends the pages where they are to go. (On an iPhone, with snapping on, they would only go to a stop.) */
  const slide = useCallback((smooth = true) => {
    const el = viewport.current;
    if (!el || aim.current === null) return;
    if (IPHONE) el.style.scrollSnapType = 'none';
    else seize();
    left.current = null;
    el.scrollTo({ left: aim.current * el.clientWidth, behavior: smooth && !reducedMotion() ? 'smooth' : 'instant' });
  }, []);
  const onScroll = useCallback(() => {
    const el = viewport.current;
    if (!el) return;
    if (touching.current) {
      if (swipe.current?.mode === 'page') {
        swipe.current.taken = swipe.current.rides = true;
        steer(swipe.current);
      }
      return;
    }
    const at = where(el);
    window.clearTimeout(still.current);
    if (aim.current === null) {
      const n = Math.max(0, Math.min(countRef.current - 1, Math.round(at)));
      if (n !== pageRef.current) arrive(n);
      still.current = window.setTimeout(there, STILL);
      return;
    }
    const off = Math.abs(at - aim.current);
    // Come to rest there (not flying past): at once, as anything drawn anew would make an iPhone jump.
    if (off < 0.001 && left.current !== null && left.current < 0.02) return there();
    still.current = window.setTimeout(() => (off > 0.01 ? slide() : there()), STILL);
    // Going away from it: past it, or back to where it came from.
    if (left.current !== null && off > left.current + 0.02) slide();
    else if (left.current !== null) left.current = off;
  }, [arrive, slide]); // eslint-disable-line react-hooks/exhaustive-deps

  /** To page `n` (one of them), sliding there or at once. */
  const go = useCallback((n: number, smooth = true) => {
    if (smooth) setAll(true);
    arrive(Math.max(0, Math.min(countRef.current - 1, n)));
    aim.current = pageRef.current;
    if (IPHONE) ahead(pageRef.current);
    else {
      stops();
      left.current = null;
    }
    slide(smooth);
    onScroll();
  }, [arrive, slide, onScroll]);
  // Once the rows are measured (and with fewer pages, games taken off): the page wanted, if there.
  useLayoutEffect(() => {
    const w = want.current;
    go(w === -1 ? count - 1 : Math.min(w, count - 1), false);
  }, [go, count]);

  const pager = useMemo<Pager>(() => ({ page: () => pageRef.current, last: () => countRef.current - 2, go }), [go]);
  const edit = useHomeEdit(main, games.map((g) => g.id), onOrder, { pager, onRemove });
  // Held in the App Library, an app is lifted out and dragged back onto a home page.
  const libDrag = useLibraryDrag(main, pager, onAdd);
  const [folder, setFolder] = useState<{ category: Category; from: DOMRect } | null>(null);
  // Always the same: not drawn again with every page turned (as the apps, AppIcon.tsx).
  const folders = useMemo(() => CATEGORIES.map((c) => <LibraryGroup key={c.id} category={c} onOpen={(from) => setFolder({ category: c, from })} />), []);
  // Left of the first page: the Season Pass, pulled in by a swipe to the right there.
  const pass = usePassPanel();

  // Pulling down: the search field follows the finger from the top (past its place it gives a
  // little more), and the search's veil comes over home with it. Only these two move (by transform
  // and opacity): home itself stays as it is, nothing is drawn again while the finger moves.
  const peek = useRef<HTMLDivElement>(null);
  const dim = useRef<HTMLDivElement>(null);
  // While a finger pulls (and until the veil has gone again), the strip under the clock dims with it.
  const [pulling, setPulling] = useState(false);
  const pullDone = useRef(0);
  useTopTint(dim, pulling);
  const pullStarts = () => {
    window.clearTimeout(pullDone.current);
    setPulling(true);
  };
  const pullEnds = (after: number) => {
    window.clearTimeout(pullDone.current);
    pullDone.current = window.setTimeout(() => setPulling(false), after);
  };
  /** Past its place the field gives only a little more. */
  const below = (dy: number) => (dy < PULL ? dy - PULL : (dy - PULL) * 0.25);
  /** Field and veil as they look pulled `dy` down. */
  const pulledLook = (dy: number) => ({ transform: `translateY(${below(dy)}px)`, opacity: Math.min(1, dy / PULL) });
  const pulled = useRef(0);
  const gliding = useRef<(() => number) | null>(null);
  const showPull = (dy: number) => {
    gliding.current?.();
    gliding.current = null;
    pulled.current = dy;
    const { transform, opacity } = pulledLook(dy);
    if (peek.current) Object.assign(peek.current.style, dy ? { transform, opacity: String(opacity) } : { transform: '', opacity: '' });
    if (dim.current) dim.current.style.opacity = dy ? String(opacity) : '';
  };
  /** Let go too early: back up from where the finger left it. */
  const dropPull = () => {
    const from = pulledLook(pulled.current);
    showPull(0);
    if (peek.current && dim.current) gliding.current = glide([[peek.current, from, pulledLook(0)], [dim.current, { opacity: from.opacity }, { opacity: 0 }]], 250, EASE);
  };
  const endPull = (dy: number) => {
    if (dy < PULL) {
      dropPull();
      return pullEnds(300);
    }
    // The search opens with its field just where this one is (the same field) over the same veil
    // (blur and all), at once: these go in the same frame. Left under it a moment longer, the two
    // veils lay over each other and the screen darkened, then lightened again.
    onSearch(below(dy));
    showPull(0);
    pullEnds(0);
  };

  /**
   * One finger on the pages: sideways turns them, down brings the search (not in the App Library,
   * which scrolls, nor while moving apps). A finger holding or moving an app is the app's.
   */
  const onTouchStart = (e: ReactTouchEvent) => {
    setAll(true);
    // On a page still settling: this swipe counts from the one it was going to (`pageRef`).
    // (The list of stops stays as it is: the pages stand still under the finger now.)
    window.clearTimeout(still.current);
    aim.current = null;
    touching.current = true;
    const t0 = e.touches[0];
    // A finger stops the phone's own way (but not where it is kept from the phone).
    if (viewport.current && !atEdge(t0.clientX)) {
      left.current = null;
      viewport.current.style.overflowX = '';
    }
    swipe.current =
      e.touches.length > 1
        ? null
        : (() => {
            const el = (e.target as Element).closest('.sb-library');
            const top = !!el && (el.querySelector('.sb-lib-scroll')?.scrollTop ?? 0) <= 0;
            return { x: t0.clientX, y: t0.clientY, dx: 0, dy: 0, lib: !!el, libTop: top, t0: Date.now(), trail: [[Date.now(), t0.clientX]] };
          })();
  };
  /** The page letting go now brings: the one beside when fast or far enough, else the one it came from. */
  const turnTo = (s: NonNullable<typeof swipe.current>) => {
    // How fast it went at the end (the last few moves).
    const [t1, x1] = s.trail[0];
    const [t2, x2] = s.trail[s.trail.length - 1];
    const v = (x2 - x1) / Math.max(1, t2 - t1);
    const past = Math.abs(s.dx) > (viewport.current?.clientWidth ?? 1) * PAST;
    // (Fast back the way it came: it stays.)
    const way = Math.abs(v) > FAST ? (v * s.dx < 0 ? 0 : Math.sign(v)) : past ? Math.sign(s.dx) : 0;
    return { v, to: Math.max(0, Math.min(countRef.current - 1, pageRef.current - way)) };
  };
  /** The phone moves the pages with the finger: if it would stop at another page than `turnTo`'s, only there. */
  const steer = (s: NonNullable<typeof swipe.current>) => {
    const el = viewport.current;
    if (!el) return;
    const { v, to } = turnTo(s);
    if (!IPHONE) stops(to);
    else if (Math.abs(v) > FAST) {
      const at = where(el);
      const list = ([...el.children] as HTMLElement[]).flatMap((p, i) => (p.style.scrollSnapAlign === 'none' ? [] : [i]));
      const next = v < 0 ? list.find((i) => i > at) : list.filter((i) => i < at).at(-1);
      if (next !== undefined && next !== to) stops(to);
    } else if (Date.now() - s.t0 > FLICK) stops(to);
    // (The app was sliding them.)
    el.style.scrollSnapType = '';
  };
  const onTouchMove = (e: ReactTouchEvent) => moved(e.touches[0]);
  const moved = ({ clientX: x, clientY: y }: { clientX: number; clientY: number }) => {
    const s = swipe.current;
    if (!s) return;
    s.dx = x - s.x;
    s.dy = y - s.y;
    if (!s.mode) {
      // An app's finger to the end: letting the app go must not turn the page as well.
      if (edit.holds() || libDrag.holds()) return void (s.mode = 'none');
      if (Math.abs(s.dx) > TURN && Math.abs(s.dx) > Math.abs(s.dy)) {
        s.mode = edit.editing || atEdge(s.x) ? 'own' : 'page';
        if (s.mode === 'own') {
          seize();
          s.from = viewport.current!.scrollLeft;
          viewport.current!.style.scrollSnapType = 'none';
        }
        // From here the page follows the finger exactly.
        s.x = x;
        s.dx = 0;
      } else if (s.dy > 12 && !s.lib && !edit.editing) {
        s.mode = 'pull';
        pullStarts();
      } else if (s.dy > 12 && s.libTop && !edit.editing) {
        // Down from the top of the App Library: its bar comes down with the finger as home's does
        // (the page stays), and let go it turns into the search (LibrarySearch.tsx).
        s.mode = 'lib';
      }
      else if (Math.abs(s.dy) > 12) s.mode = 'none';
      else return;
    }
    if (s.mode === 'page' || s.mode === 'own') {
      if (edit.holds()) {
        // The finger took an app after all: the pages back where they were.
        s.mode = 'none';
        return go(pageRef.current);
      }
      s.trail.push([Date.now(), x]);
      if (s.trail.length > 6) s.trail.shift();
      if (s.mode === 'own') viewport.current!.scrollLeft = s.from! - s.dx;
      // Right from the first page: the Season Pass comes in with the finger; the pages stay.
      if (pageRef.current === 0 && !edit.editing) pass.api.follow(s.dx);
      if (s.rides) steer(s);
    } else if (s.mode === 'pull') {
      if (edit.editing) {
        // Held until the apps wiggle: this finger moves an app now.
        s.mode = 'none';
        return endPull(0);
      }
      showPull(Math.max(0, s.dy - 12) * GIVE);
    } else if (s.mode === 'lib') pullLib(Math.max(0, Math.min(LIB_MAX, (s.dy - 12) * LIB_GIVE)));
  };
  /** The App Library's bar `d` px down; the folders fade until letting go opens the search. */
  const pullLib = (d: number, glide = false) => {
    const bar = lib.current?.querySelector<HTMLElement>('.sb-lib-search');
    const folders = lib.current?.querySelector<HTMLElement>('.sb-lib-scroll');
    if (!bar || !folders) return;
    libPulled.current = d;
    bar.style.transition = glide ? 'transform 0.25s cubic-bezier(0.2, 0.8, 0.25, 1)' : 'none';
    bar.style.transform = d ? `translateY(${d}px)` : '';
    folders.style.transition = glide ? '' : 'none';
    folders.style.opacity = d ? String(Math.max(0, 1 - d / LIB_PULL)) : '';
  };
  const endLib = (open: boolean) => {
    const d = libPulled.current;
    // The search has the same bar, and starts it just where this one is.
    if (open && d >= LIB_PULL) setLibSearch(d);
    pullLib(0, true);
  };
  const onTouchEnd = (e: ReactTouchEvent) => {
    // (The last stretch of a very quick one may come only now.)
    if (e.changedTouches[0]) moved(e.changedTouches[0]);
    const s = swipe.current;
    swipe.current = null;
    touching.current = false;
    if (s?.mode === 'page' || s?.mode === 'own') {
      const { v, to } = turnTo(s);
      if (pageRef.current === 0 && !edit.editing) pass.api.settle(s.dx > 0 && pass.api.decide(s.dx, v));
      if (s.mode === 'own' || !s.taken) return go(to);
      arrive(to);
      aim.current = to;
      left.current = Math.abs(where(viewport.current!) - to);
      if (s.rides) ahead(to);
      return onScroll();
    }
    if (s?.mode === 'pull') endPull(Math.max(0, s.dy - 12) * GIVE);
    else if (s?.mode === 'lib') endLib(true);
    // Under a finger that only touched them, the pages stopped where they were.
    aim.current = pageRef.current;
    onScroll();
  };
  const onTouchCancel = () => {
    const s = swipe.current;
    swipe.current = null;
    touching.current = false;
    if (s?.mode === 'own') return go(pageRef.current);
    if (s?.mode === 'page') pass.api.settle(false);
    else if (s?.mode === 'pull') endPull(0);
    else if (s?.mode === 'lib') endLib(false);
    // The phone has taken the finger: wherever it goes with it.
    onScroll();
  };
  // A finger pulling something down doesn't turn the pages too (only a listener that isn't passive can say so).
  useEffect(() => {
    const el = viewport.current;
    const stop = (e: TouchEvent) => {
      if (swipe.current?.mode === 'pull' || swipe.current?.mode === 'lib') e.preventDefault();
    };
    el?.addEventListener('touchmove', stop, { passive: false });
    return () => el?.removeEventListener('touchmove', stop);
  }, []);

  // Without a finger the pages scroll by themselves; back from the first one, the Season Pass comes.
  const wheel = useRef(0);
  const onWheel = (e: ReactWheelEvent) => {
    aim.current = null;
    if (e.deltaX > -20 || Math.abs(e.deltaX) < Math.abs(e.deltaY) || pageRef.current > 0 || edit.editing) return;
    const now = Date.now();
    if (now - wheel.current < 500) return;
    wheel.current = now;
    pass.api.settle(true);
  };

  return (
    <main
      ref={main}
      className={`screen os-home ios${returning ? ' back' : ''}${edit.editing ? ' editing' : ''}${wall.background ? ' has-wall' : ''}${wall.photo ? ' wall-photo' : ''}`}
      style={{ ...(wall.background ? { background: wall.background } : {}), '--sb-row-gap': `${fit.gap}px`, '--sb-cell': `${fit.cell}px` } as CSSProperties}
      {...edit.handlers}
    >
      {/* The search's veil and its own bar (see Search.tsx), coming down with the finger. */}
      <div className="sb-pull-dim" ref={dim} aria-hidden />
      <div className="sb-peek" ref={peek} aria-hidden>
        <div className="os-search-bar">
          <span className="search-pill">
            <SearchIcon />
            {t('Search games')}
          </span>
          <span className="os-search-cancel">{t('Cancel')}</span>
        </div>
      </div>
      <div
        className="sb-pages"
        ref={viewport}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchCancel}
        // (Sent when the phone takes the finger, before it scrolls.)
        onPointerCancel={() => {
          if (swipe.current) swipe.current.taken = true;
        }}
        onScroll={() => {
          // (Let go before the pages moved, they do now.)
          if (left.current !== null && !touching.current) {
            ahead(pageRef.current);
            viewport.current!.style.scrollSnapType = '';
          }
          onScroll();
        }}
        onWheel={onWheel}
        // Tabbing into another page: that page shows.
        onFocus={(e) => {
          const at = [...e.currentTarget.children].findIndex((c) => c.contains(e.target));
          if (at >= 0 && at !== pageRef.current) go(at);
        }}
      >
        {pages.map((list, i) => (
          <section key={i} className={`sb-page${i ? ' sb-more' : ''}`} aria-label={t('Page {n}', { n: i + 1 })}>
            {i === 0 && (
              <div className="sb-widgets">
                <div className="sb-widget">
                  <CrewWidget players={players} />
                  <span className="app-label" aria-hidden>
                    {t('Crew')}
                  </span>
                </div>
                <div className="sb-widget">
                  <LastWidget game={recent[0] ?? null} onShuffle={onShuffle} />
                  <span className="app-label" aria-hidden>
                    {recent[0] ? t('Last played') : t('Shuffle')}
                  </span>
                </div>
              </div>
            )}
            <div className="os-grid movable" ref={i === 0 ? grid : undefined}>
              {drawn(i) && list.map((g) => <GameApp key={g.id} game={g} returning={g.id === returning} removable />)}
            </div>
          </section>
        ))}
        <section ref={lib} className={`sb-page sb-library${libSearch !== null ? ' searching' : ''}`} aria-label={t('App Library')} {...libDrag.handlers}>
          {/* The library's own search (a list from A to Z), not Spotlight. The bar stays, the folders scroll under it. */}
          <Tap className="sb-lib-search search-pill" onClick={() => setLibSearch(0)}>
            <SearchIcon />
            {t('App Library')}
          </Tap>
          <div className="sb-lib-scroll">
            <div className="sb-folders">
              {drawn(count - 1) && folders}
            </div>
          </div>
        </section>
      </div>
      {/* Above the dock just the page dots (a tap on one turns to it); while moving apps, Done there. */}
      {edit.editing ? (
        <button type="button" className="sb-search os-done" onClick={edit.done}>
          {t('Done')}
        </button>
      ) : (
        <div className="sb-dots-bar" aria-label={t('Page {n}', { n: page + 1 })}>
          <span className="sb-dots">
            {Array.from({ length: count }, (_, i) => (
              <button key={i} type="button" className={i === page ? 'on' : ''} aria-current={i === page || undefined} onClick={() => go(i)} aria-label={t('Page {n}', { n: i + 1 })} />
            ))}
          </span>
        </div>
      )}
      <nav className="sb-dock" aria-label={t('Dock')}>
        {dock}
      </nav>
      {pass.node}
      {folder && <LibraryFolder category={folder.category} from={folder.from} onClose={() => setFolder(null)} />}
      {libSearch !== null && <LibrarySearch pulled={libSearch} onClose={() => setLibSearch(null)} />}
    </main>
  );
}

const inCategory = (category: Category) => GAMES.filter((g) => g.categories.includes(category.id));

/** One folder of the App Library: three games big, the rest small in the fourth corner (a tap opens them all). */
export function LibraryGroup({ category, onOpen }: { category: Category; onOpen: (from: DOMRect) => void }) {
  const list = inCategory(category);
  if (!list.length) return null;
  const many = list.length > 4;
  const big = list.slice(0, many ? 3 : 4);
  const rest = many ? list.slice(3, 7) : [];
  return (
    <div className="lib-group">
      <div className="lib-box">
        {big.map((g) => (
          <GameApp key={g.id} game={g} />
        ))}
        {rest.length > 0 && (
          <Tap className="lib-more" onClick={(e) => onOpen(e.currentTarget.getBoundingClientRect())} ariaLabel={`${t(category.label)}: ${t('All games')}`}>
            {rest.map((g) => (
              <IconArt key={g.id} color={g.color} size="sm">
                <GameGlyph game={g} />
              </IconArt>
            ))}
          </Tap>
        )}
      </div>
      <span className="lib-label">{t(category.label)}</span>
    </div>
  );
}

/**
 * A folder of the App Library opened: all its games over the blurred home screen, as the iPhone
 * opens one: it grows out of the corner that was tapped and shrinks back into it. A tap beside it
 * (or Escape) closes it.
 */
function LibraryFolder({ category, from, onClose }: { category: Category; from: DOMRect; onClose: () => void }) {
  const [closing, setClosing] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useTopTint(wrap);
  // Where it comes from: the tapped corner, as a point in the panel and its size against the panel's.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    if (!box.width) return;
    el.style.setProperty('--from-x', `${from.left + from.width / 2 - box.left}px`);
    el.style.setProperty('--from-y', `${from.top + from.height / 2 - box.top}px`);
    el.style.setProperty('--from-scale', `${Math.min(0.9, Math.max(0.1, from.width / box.width))}`);
  }, [from]);
  const close = useCallback(() => {
    setClosing(true);
    window.setTimeout(onClose, 180);
  }, [onClose]);
  useLayer(true, close, panel);
  return (
    <div ref={wrap} className={`sb-folder-wrap${closing ? ' closing' : ''}`} onClick={(e) => e.target === e.currentTarget && close()}>
      <h2 className="sb-folder-title" onClick={close}>
        {t(category.label)}
      </h2>
      <div ref={panel} className="sb-folder" role="dialog" aria-modal="true" aria-label={t(category.label)}>
        <div className="os-grid sb-folder-grid">
          {inCategory(category).map((g) => (
            <GameApp key={g.id} game={g} />
          ))}
        </div>
      </div>
    </div>
  );
}
