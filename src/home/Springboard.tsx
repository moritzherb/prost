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
import { carry } from '../lib/carry';
import { useLayer } from '../lib/layers';
import { useTopTint } from '../lib/useTopTint';
import { GameApp, GameGlyph, IconArt } from './AppIcon';
import { useHomeEdit, type Pager } from './useHomeEdit';
import { landAt, pack } from './order';
import { useRows } from './useRows';
import { findGame, GAMES } from '../games/registry';
import LibrarySearch from './LibrarySearch';
import Search, { type SearchPull } from './Search';
import { useLibraryDrag } from './useLibraryDrag';
import { usePassPanel } from './PassPanel';
import { EditBar, WidgetCell } from './Widgets';

export interface HomeProps {
  /** The game just closed, to let its icon settle back. */
  returning: string | null;
  /** The four apps in the dock. */
  dock: ReactNode;
  /** What the search shows before anything is typed. */
  suggestions: GameDefinition[];
  /** The wallpaper (lib/wallpaper.ts). */
  wall: { background?: string; photo: boolean };
  /** The games and widgets in the order the user arranged them, and how to keep a new order. */
  items: string[];
  onOrder: (ids: string[]) => void;
  /** The widgets by their id (home/order.ts), and the name under each. */
  widgets: Record<string, { node: ReactNode; label: string }>;
  /** The "−" on a wiggling app or widget: take it off the home screen (after asking). */
  onRemove: (id: string) => void;
  /** Tapped while they wiggle: a widget with something to choose opens for it. */
  onTap: (id: string) => void;
  /** The plus beside Done: another widget, in front of the one given (null: after the others). */
  onPlus: (before: string | null, full?: boolean) => void;
  /** Android, from all games: put one back on the home screen, after the one given (or first). */
  onAdd?: (id: string, after: string | null) => void;
  /** Android: the games that fit on the home screen now (the rest only in all games). */
  onVisible?: (ids: string[]) => void;
}

/** The App Library's bar pulled down: how much of the finger's way it goes, how far at most, and from
 *  where on letting go opens its search (px). */
const LIB_GIVE = 0.55;
const LIB_MAX = 90;
const LIB_PULL = 30;
/** A finger this far sideways (more than up or down) is turning the page. */
const TURN = 10;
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
 * The iPhone home screen: the widgets and the games in one grid (order.ts, pack), in as many rows as
 * the phone has room for, the rest on the next page and the App Library last. Above the dock, the page dots. Pulling home down brings the search, as on an iPhone (Search.tsx).
 *
 * The pages turn the phone's way, one per swipe: they follow the finger, and a short flick (or
 * past a quarter of the width) brings the next one, never further, never past the last.
 */
export default function Springboard({ returning, dock, wall, suggestions, items, widgets, onOrder, onRemove, onTap, onPlus, onAdd }: HomeProps) {
  const grid = useRef<HTMLDivElement>(null);
  // One grid on every page, as on an iPhone.
  const fit = useRows(grid, pageRoom);
  const pages = pack(items, fit.rows);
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
  /** The App Library's bar so many px down; the folders fade until letting go opens the search. */
  const libPull = useMemo(() => {
    const part = (what: string) => lib.current?.querySelector<HTMLElement>(what) ?? null;
    return carry((d) => [
      [part('.sb-lib-search'), { transform: `translateY(${d}px)` }],
      [part('.sb-lib-scroll'), { opacity: Math.max(0, 1 - d / LIB_PULL) }],
    ]);
  }, []);
  const pageRef = useRef(page);
  /** The strip, counted in pages. */
  const turn = useMemo(() => carry((at) => [[strip.current, { transform: `translate3d(${-at * 100}%, 0, 0)` }]]), []);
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
    const to = Math.max(0, Math.min(countRef.current - 1, n));
    pageRef.current = to;
    want.current = to === countRef.current - 1 ? -1 : to;
    if (slide) turn.rest(to);
    else turn.put(to);
    setPage(to);
  }, [turn]);
  // Once the rows are measured (and with fewer pages, games taken off): the page wanted, if there.
  useLayoutEffect(() => {
    const w = want.current;
    go(w === -1 ? count - 1 : Math.min(w, count - 1), false);
  }, [go, count]);

  const pager = useMemo<Pager>(() => ({ page: () => pageRef.current, last: () => countRef.current - 2, go }), [go]);
  /** Let go with its middle at `at`: counted in cells of the grid, which is the same on every page. */
  const landing = (id: string, at: { x: number; y: number }) => {
    const g = grid.current!;
    const box = g.getBoundingClientRect();
    const look = getComputedStyle(g);
    const side = parseFloat(look.paddingLeft);
    const cell = parseFloat(look.gridTemplateColumns);
    const pitch = (box.width - 2 * side - cell) / 3;
    // (The first page may be out to the side: only its place on its page counts.)
    const left = viewport.current!.getBoundingClientRect().left + box.left - g.closest('.sb-page')!.getBoundingClientRect().left + side;
    // Under the pages is the dock: nobody's place.
    if (at.y > box.bottom + fit.cell / 2) return undefined;
    return landAt(items, id, fit.rows, pageRef.current, (at.x - left - cell / 2) / pitch, (at.y - box.top - parseFloat(look.paddingTop) - fit.cell / 2) / (fit.cell + fit.gap));
  };
  const edit = useHomeEdit(main, items, onOrder, { pager, landing, onRemove, onTap });
  // Held in the App Library, an app is lifted out and dragged back onto a home page.
  const libDrag = useLibraryDrag(main, pager, onAdd);
  const [folder, setFolder] = useState<{ category: Category; from: DOMRect } | null>(null);
  // Always the same: not drawn again with every page turned (as the apps, AppIcon.tsx).
  const folders = useMemo(() => CATEGORIES.map((c) => <LibraryGroup key={c.id} category={c} onOpen={(from) => setFolder({ category: c, from })} />), []);
  // Left of the first page: the Season Pass, pulled in by a swipe to the right there.
  const pass = usePassPanel();

  const search = useRef<SearchPull>(null);

  /**
   * One finger on the pages: sideways turns them, down brings the search (not in the App Library,
   * which scrolls, nor while moving apps). A finger holding or moving an app is the app's.
   */
  const swipe = useRef<{ x: number; y: number; mode?: 'page' | 'pull' | 'lib' | 'none'; from: number; dx: number; dy: number; lib: boolean; libTop: boolean; trail: [number, number][] } | null>(null);
  /** The finger turned the page that was at `from` by `dx` px (`going`: how fast it goes, as it takes hold). */
  const turnTo = (from: number, dx: number, going?: number) => {
    const w = viewport.current?.clientWidth ?? 1;
    const to = from - dx / w;
    const end = countRef.current - 1;
    // Right from the first page: the Season Pass comes in with the finger; the pages stay.
    if (pageRef.current === 0 && !edit.editing) {
      pass.api.follow(Math.max(0, -to), going && -going);
      if (to < 0) return void (turn.at() && turn.follow(0));
    }
    // Past the last page it gives only a little, as on the phone.
    const past = to < 0 ? to : Math.max(0, to - end);
    turn.follow(to - past * 0.7, going);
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
            return { x: t0.clientX, y: t0.clientY, from: 0, dx: 0, dy: 0, lib: !!el, libTop: top, trail: [[Date.now(), t0.clientX]] };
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
        // From here the page follows the finger exactly, from where it is: still settling, it is caught.
        const going = -s.dx / (viewport.current?.clientWidth ?? 1) / Math.max(1, Date.now() - s.trail[0][0]);
        s.x = x;
        s.dx = 0;
        s.from = turn.at();
        s.trail.push([Date.now(), x]);
        return turnTo(s.from, 0, going);
      } else if (s.dy > 12 && !s.lib && !edit.editing) {
        s.mode = 'pull';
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
      turnTo(s.from, s.dx);
    } else if (s.mode === 'pull') {
      if (edit.editing) {
        // Held until the apps wiggle: this finger moves an app now.
        s.mode = 'none';
        return search.current?.letGo(false);
      }
      search.current?.follow(s.dy - 12);
    } else if (s.mode === 'lib') libPull.follow((libPulled.current = Math.max(0, Math.min(LIB_MAX, (s.dy - 12) * LIB_GIVE))));
  };
  const endLib = (open: boolean) => {
    // The search has the same bar, and starts it just where this one is.
    if (open && libPulled.current >= LIB_PULL) setLibSearch(libPulled.current);
    libPull.rest(0, undefined, 260);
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
    } else if (s?.mode === 'pull') search.current?.letGo(true);
    else if (s?.mode === 'lib') endLib(true);
  };
  const onTouchCancel = () => {
    const s = swipe.current;
    swipe.current = null;
    if (s?.mode === 'page') {
      pass.api.settle(false);
      go(pageRef.current);
    } else if (s?.mode === 'pull') search.current?.letGo(false);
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
              <div className="os-grid movable" ref={i === 0 ? grid : undefined}>
                {drawn(i) &&
                  list.map(({ id, row, col }) =>
                    // Only a widget says where it is: the apps flow around it, one after the other.
                    widgets[id] ? (
                      <WidgetCell key={id} id={id} label={widgets[id].label} at={{ row, col }}>
                        {widgets[id].node}
                      </WidgetCell>
                    ) : (
                      <GameApp key={id} game={findGame(id)!} returning={id === returning} removable />
                    ),
                  )}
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
      {/* Above the dock just the page dots (a tap on one turns to it); while moving apps, Done and the plus there. */}
      {edit.editing ? (
        <EditBar className="sb-search" onDone={edit.done} onPlus={() => onPlus(pages[Math.min(page, count - 2)][0]?.id ?? null)} />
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
      {all && <Search ref={search} suggestions={suggestions} />}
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
