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
/** The pulled field gliding into its place as the search opens (Search.tsx does the same). */
/** A finger this far sideways (more than up or down) is turning the page. */
const TURN = 10;
/** Let go past this share of the width, or this fast (px/ms), and the next page comes. */
const PAST = 0.25;
const FAST = 0.3;
/** The pages settling, as an iPhone's do. */
const SETTLE = 'transform 0.38s cubic-bezier(0.2, 0.8, 0.25, 1)';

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
 * The pages turn the phone's way, one per swipe: they follow the finger, and a short flick (or
 * past a quarter of the width) brings the next one, never further, never past the last.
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
  const strip = useRef<HTMLDivElement>(null);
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

  /** To page `n` (one of them), sliding there or at once. */
  const go = useCallback((n: number, slide = true) => {
    if (slide) setAll(true);
    const el = strip.current;
    const to = Math.max(0, Math.min(countRef.current - 1, n));
    pageRef.current = to;
    want.current = to === countRef.current - 1 ? -1 : to;
    setPage(to);
    if (!el) return;
    el.style.transition = slide ? SETTLE : 'none';
    el.style.transform = `translate3d(${-to * 100}%, 0, 0)`;
  }, []);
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
  const swipe = useRef<{ x: number; y: number; mode?: 'page' | 'pull' | 'lib' | 'none'; dx: number; dy: number; lib: boolean; libTop: boolean; trail: [number, number][] } | null>(null);
  const turnTo = (dx: number) => {
    const el = strip.current;
    const w = viewport.current?.clientWidth ?? 1;
    if (!el) return;
    const at = pageRef.current;
    // Right from the first page: the Season Pass comes in with the finger; the pages stay.
    if (at === 0 && !edit.editing) {
      pass.api.follow(dx);
      if (dx > 0) return void (el.style.transform = 'translate3d(0, 0, 0)');
    }
    // Past the last page it gives only a little, as on the phone.
    const edge = (at === 0 && dx > 0) || (at === countRef.current - 1 && dx < 0);
    el.style.transform = `translate3d(${-at * w + (edge ? dx * 0.3 : dx)}px, 0, 0)`;
  };
  const onTouchStart = (e: ReactTouchEvent) => {
    setAll(true);
    const t0 = e.touches[0];
    swipe.current =
      e.touches.length > 1
        ? null
        : (() => {
            const el = (e.target as Element).closest('.sb-library');
            const top = !!el && (el.querySelector('.sb-lib-scroll')?.scrollTop ?? 0) <= 0;
            return { x: t0.clientX, y: t0.clientY, dx: 0, dy: 0, lib: !!el, libTop: top, trail: [[Date.now(), t0.clientX]] };
          })();
  };
  const onTouchMove = (e: ReactTouchEvent) => {
    const s = swipe.current;
    if (!s) return;
    const x = e.touches[0].clientX;
    const y = e.touches[0].clientY;
    s.dx = x - s.x;
    s.dy = y - s.y;
    if (!s.mode) {
      if (edit.holds() || libDrag.holds()) return;
      if (Math.abs(s.dx) > TURN && Math.abs(s.dx) > Math.abs(s.dy)) {
        s.mode = 'page';
        if (strip.current) strip.current.style.transition = 'none';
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
    if (s.mode === 'page') {
      if (edit.holds()) {
        // The finger took an app after all: the pages back where they were.
        s.mode = 'none';
        return go(pageRef.current);
      }
      s.trail.push([Date.now(), x]);
      if (s.trail.length > 6) s.trail.shift();
      turnTo(s.dx);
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
  const onTouchEnd = () => {
    const s = swipe.current;
    swipe.current = null;
    if (s?.mode === 'page') {
      const w = viewport.current?.clientWidth ?? 1;
      // How fast it went at the end (the last few moves).
      const [t1, x1] = s.trail[0];
      const [t2, x2] = s.trail[s.trail.length - 1];
      const v = (x2 - x1) / Math.max(1, t2 - t1);
      if (pageRef.current === 0 && !edit.editing && s.dx > 0) return pass.api.settle(pass.api.decide(s.dx, v));
      pass.api.settle(false);
      const dir = Math.abs(v) > FAST ? -Math.sign(v) : Math.abs(s.dx) > w * PAST ? -Math.sign(s.dx) : 0;
      go(pageRef.current + dir);
    } else if (s?.mode === 'pull') endPull(Math.max(0, s.dy - 12) * GIVE);
    else if (s?.mode === 'lib') endLib(true);
  };
  const onTouchCancel = () => {
    const s = swipe.current;
    swipe.current = null;
    if (s?.mode === 'page') {
      pass.api.settle(false);
      go(pageRef.current);
    } else if (s?.mode === 'pull') endPull(0);
    else if (s?.mode === 'lib') endLib(false);
  };

  // Without a finger: a sideways wheel or trackpad swipe turns a page, one at a time.
  const wheel = useRef(0);
  const onWheel = (e: ReactWheelEvent) => {
    if (Math.abs(e.deltaX) < 20 || Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
    const now = Date.now();
    if (now - wheel.current < 500) return;
    wheel.current = now;
    if (pageRef.current === 0 && e.deltaX < 0 && !edit.editing) return pass.api.settle(true);
    go(pageRef.current + Math.sign(e.deltaX));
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
        onWheel={onWheel}
        // Tabbing into another page: that page shows (and nothing scrolls the pages by itself).
        onFocus={(e) => {
          const at = [...(strip.current?.children ?? [])].findIndex((c) => c.contains(e.target));
          if (viewport.current) viewport.current.scrollLeft = 0;
          if (at >= 0 && at !== pageRef.current) go(at);
        }}
      >
        <div className="sb-strip" ref={strip}>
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
