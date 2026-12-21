import { useCallback, useEffect, useRef, useState } from 'react';
import { PhoneIcon, SearchIcon } from '../components/Icons';
import Tap from '../components/Tap';
import { GAMES } from '../games/registry';
import { CATEGORIES, type GameDefinition } from '../games/types';
import { t } from '../i18n';
import { buzz, sfx } from '../lib/fx';
import { navigate, paths } from '../lib/router';
import { useTopTint } from '../lib/useTopTint';
import { GameApp } from './AppIcon';
import { searchGames } from './search-logic';
import type { HomeProps } from './Springboard';
import { useHomeEdit } from './useHomeEdit';
import { usePassPanel } from './PassPanel';
import { useRows } from './useRows';
import { CrewCookie, LastWidget } from './Widgets';

/**
 * The Android home screen (a Pixel's): the date and the crew at a glance, the shuffle on a cookie
 * and the last game as widgets, four rows of games, the dock and the search bar at the bottom.
 * All games sit in the drawer: a swipe up opens it, the search bar opens it searching.
 */
export default function Launcher({
  players,
  recent,
  favorites,
  onOrder,
  onRemove,
  onAdd,
  onVisible,
  returning,
  dock,
  wall,
  date,
  onShuffle,
}: Omit<HomeProps, 'games'> & { favorites: GameDefinition[]; date: string }) {
  /** The drawer: shut, open, or open with its search field ready to type in. */
  const [drawer, setDrawer] = useState<false | 'open' | 'search'>(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const rows = useRows(grid, 2, 4);
  const main = useRef<HTMLElement>(null);
  const edit = useHomeEdit(main, favorites.map((g) => g.id), onOrder, { onRemove });
  // The Season Pass, pulled in from the left by a swipe to the right, as on the iPhone look.
  const pass = usePassPanel();
  const pull = useRef<{ x: number; y: number; on: boolean; dx: number; trail: [number, number][] } | null>(null);
  const shownIds = favorites.slice(0, rows * 4).map((g) => g.id);
  const shownKey = shownIds.join();
  useEffect(() => {
    onVisible?.(shownIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey, onVisible]);

  return (
    <main
      ref={main}
      className={`screen os-home android${returning ? ' back' : ''}${edit.editing ? ' editing' : ''}${wall.background ? ' has-wall' : ''}${wall.photo ? ' wall-photo' : ''}`}
      style={wall.background ? { background: wall.background } : undefined}
      {...edit.handlers}
      onPointerDown={(e) => {
        start.current = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY };
        edit.handlers.onPointerDown(e);
      }}
      onTouchStart={(e) => {
        const p = e.touches[0];
        pull.current = e.touches.length === 1 && !drawer ? { x: p.clientX, y: p.clientY, on: false, dx: 0, trail: [[Date.now(), p.clientX]] } : null;
      }}
      onTouchMove={(e) => {
        const s = pull.current;
        if (!s || edit.editing || edit.holds()) return;
        const x = e.touches[0].clientX;
        const dx = x - s.x;
        if (!s.on) {
          if (dx > 10 && dx > Math.abs(e.touches[0].clientY - s.y)) {
            s.on = true;
            s.x = x;
          } else if (Math.abs(e.touches[0].clientY - s.y) > 12 || dx < -10) return void (pull.current = null);
          return;
        }
        s.dx = dx;
        s.trail.push([Date.now(), x]);
        if (s.trail.length > 6) s.trail.shift();
        pass.api.follow(dx);
      }}
      onTouchEnd={() => {
        const s = pull.current;
        pull.current = null;
        if (!s?.on) return;
        const [t1, x1] = s.trail[0];
        const [t2, x2] = s.trail[s.trail.length - 1];
        pass.api.settle(pass.api.decide(s.dx, (x2 - x1) / Math.max(1, t2 - t1)));
      }}
      onTouchCancel={() => {
        if (pull.current?.on) pass.api.settle(false);
        pull.current = null;
      }}
      onPointerUp={(e) => {
        const s = start.current;
        start.current = null;
        // Swiping up opens all games (not while moving apps).
        if (s && !edit.editing && s.y - e.clientY > 70 && Math.abs(e.clientX - s.x) < 60) setDrawer('open');
        edit.handlers.onPointerUp(e);
      }}
    >
      <header className="la-glance">
        <span className="la-date">{date}</span>
      </header>
      <div className="la-widgets">
        <CrewCookie players={players} />
        {recent[0] ? (
          <LastWidget game={recent[0]} onShuffle={onShuffle} />
        ) : (
          <Tap className="widget w-last w-together" onClick={() => navigate(paths.room)} ariaLabel={t('Together')}>
            <span className="w-kicker">{t('Together')}</span>
            <span className="w-pop" aria-hidden>
              <PhoneIcon />
            </span>
            <span className="w-title">{t('Every phone joins')}</span>
          </Tap>
        )}
      </div>
      <div className="os-grid la-grid movable" ref={grid}>
        {favorites.slice(0, rows * 4).map((g) => (
          <GameApp key={g.id} game={g} returning={g.id === returning} removable />
        ))}
      </div>
      <nav className="la-dock" aria-label={t('Dock')}>
        {dock}
      </nav>
      {/* While moving apps, Done takes the search bar's place. */}
      {edit.editing ? (
        <button type="button" className="la-search os-done" onClick={edit.done}>
          {t('Done')}
        </button>
      ) : (
        <div className="la-search">
          {/* A house: straight to the Hub. */}
          <button type="button" className="la-mark" aria-label={t('Hub')} onClick={() => navigate(paths.hub())}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
              <path d="M12 3.6 3.4 10.7a1.2 1.2 0 0 0 1.5 1.9l.6-.5v7.1c0 .9.7 1.6 1.6 1.6h3.2v-5.2h3.4v5.2h3.2c.9 0 1.6-.7 1.6-1.6v-7.1l.6.5a1.2 1.2 0 0 0 1.5-1.9z" />
            </svg>
          </button>
          <button type="button" className="la-search-go" onClick={() => setDrawer('search')}>
            <span className="la-search-text">{t('Search games')}</span>
            <SearchIcon />
          </button>
        </div>
      )}
      {pass.node}
      {drawer && (
        <Drawer
          onClose={() => setDrawer(false)}
          searching={drawer === 'search'}
          returning={returning}
          home={shownIds}
          full={favorites.length >= rows * 4}
          onAdd={onAdd}
        />
      )}
    </main>
  );
}

/**
 * All games, A to Z, in a sheet from the bottom, like the app drawer, with its search field on top:
 * typing there narrows the games right here. Swiping it down closes it (from anywhere on it while
 * the games are scrolled to the top).
 */
function Drawer({
  onClose,
  searching,
  returning,
  home,
  full,
  onAdd,
}: {
  onClose: () => void;
  searching: boolean;
  returning: string | null;
  /** The games showing on the home screen, in order. */
  home: string[];
  /** No room left there. */
  full: boolean;
  onAdd?: (id: string, after: string | null) => void;
}) {
  const [closing, setClosing] = useState(false);
  // Held on a game: a little menu over it (put it on the home screen), as on an Android phone.
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const hold = useRef<{ x: number; y: number; timer: number } | null>(null);
  const held = useRef(false);
  const letGo = () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  };
  const holdHandlers = {
    onPointerDown: (e: React.PointerEvent) => {
      const app = (e.target as Element).closest<HTMLElement>('.app[data-id]');
      held.current = false;
      if (!app || !onAdd) return;
      const id = app.dataset.id!;
      const timer = window.setTimeout(() => {
        held.current = true;
        hold.current = null;
        buzz(15);
        const r = app.getBoundingClientRect();
        setMenu({ id, x: Math.min(window.innerWidth - 120, Math.max(120, r.left + r.width / 2)), y: r.top });
      }, 450);
      hold.current = { x: e.clientX, y: e.clientY, timer };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const h = hold.current;
      if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 8) letGo();
    },
    onPointerUp: letGo,
    onPointerCancel: letGo,
    // A hold isn't a tap: the game doesn't open.
    onClickCapture: (e: React.MouseEvent) => {
      if (!held.current) return;
      held.current = false;
      e.stopPropagation();
      e.preventDefault();
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
  const [query, setQuery] = useState('');
  const sheet = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  // While the field has the keyboard up: a Done bar stands just over the keyboard (its distance from
  // the bottom of the window, px), to put the keyboard away with a tap.
  const [kb, setKb] = useState<number | null>(null);
  useEffect(() => {
    if (kb === null) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const place = () => setKb(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    place();
    vv.addEventListener('resize', place);
    vv.addEventListener('scroll', place);
    return () => {
      vv.removeEventListener('resize', place);
      vv.removeEventListener('scroll', place);
    };
    // Only on the keyboard coming up or going: the bar follows it from there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kb === null]);
  // The dim is its own layer, so closing can fade it while the sheet slides down (and the strip under
  // the clock goes along with it).
  const dim = useRef<HTMLDivElement>(null);
  useTopTint(dim);
  useEffect(() => {
    // Without scrolling: a phone would push the page up to show the field.
    if (searching) input.current?.focus({ preventScroll: true });
  }, [searching]);
  const pull = useRef<{ y: number; t: number; dy: number; on: boolean } | null>(null);
  const close = useCallback(() => {
    setClosing(true);
    window.setTimeout(onClose, 230);
  }, [onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);
  const sorted = [...GAMES].sort((a, b) => t(a.name).localeCompare(t(b.name)));
  const shown = query.trim()
    ? searchGames(query, sorted, (g) => [t(g.name), t(g.tagline), ...g.categories.map((c) => t(CATEGORIES.find((x) => x.id === c)?.label ?? ''))])
    : sorted;
  return (
    <div
      ref={wrap}
      className={`sheet-backdrop la-drawer-wrap${closing ? ' closing' : ''}`}
      onClick={(e) => {
        // Letting go of a hold over its menu clicks here (the nearest box both share): not a tap beside.
        if (held.current) return void (held.current = false);
        if (e.target === e.currentTarget) close();
      }}
    >
      <div ref={dim} className="la-drawer-dim" aria-hidden />
      <div
        ref={sheet}
        className="la-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={t('All games')}
        onTouchStart={(e) => {
          const scrolled = (list.current?.scrollTop ?? 0) > 0 && list.current?.contains(e.target as Node);
          pull.current = scrolled ? null : { y: e.touches[0].clientY, t: Date.now(), dy: 0, on: false };
        }}
        onTouchMove={(e) => {
          const p = pull.current;
          const el = sheet.current;
          if (!p || !el) return;
          const dy = e.touches[0].clientY - p.y;
          if (!p.on) {
            // Up is scrolling the games; down, past a little, pulls the drawer.
            if (dy < -6) pull.current = null;
            if (dy < 8) return;
            p.on = true;
            input.current?.blur();
          }
          p.dy = Math.max(0, dy - 8);
          el.style.transition = 'none';
          el.style.transform = `translateY(${p.dy}px)`;
        }}
        onTouchEnd={() => {
          const p = pull.current;
          const el = sheet.current;
          pull.current = null;
          if (!p?.on || !el) return;
          el.style.transition = '';
          const fast = p.dy / Math.max(1, Date.now() - p.t) > 0.5;
          if (p.dy > 110 || fast) {
            el.style.transform = '';
            close();
          } else el.style.transform = '';
        }}
      >
        <button type="button" className="la-handle" onClick={close} aria-label={t('Close')} />
        <label className="la-drawer-search">
          <SearchIcon />
          <input
            ref={input}
            type="search"
            enterKeyHint="done"
            autoComplete="off"
            placeholder={t('Search games')}
            aria-label={t('Search games')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setKb((k) => k ?? 0)}
            onBlur={() => setKb(null)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </label>
        {shown.length ? (
          <div className="os-grid la-drawer-grid" ref={list} {...holdHandlers}>
            {shown.map((g) => (
              <GameApp key={g.id} game={g} returning={g.id === returning} />
            ))}
          </div>
        ) : (
          <p className="la-drawer-none">{t('No game called “{q}”', { q: query.trim() })}</p>
        )}
      </div>
      {kb !== null && (
        <div className="la-kb-bar" style={{ bottom: kb }}>
          {/* Pressed before the field lets go of the keyboard (a tap would blur it first, then miss). */}
          <button type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => input.current?.blur()}>
            {t('Done')}
          </button>
        </div>
      )}
      {menu && (
        // Closed by a new touch beside it (letting go of the hold that opened it lands here too).
        <div className="la-menu-wrap" onPointerDown={() => setMenu(null)}>
          <div className="la-menu" role="menu" style={{ left: menu.x, top: menu.y }} onPointerDown={(e) => e.stopPropagation()}>
            {home.includes(menu.id) ? (
              <span className="la-menu-item done" role="menuitem" aria-disabled>
                <HomeIcon />
                {t('On your home screen')}
              </span>
            ) : full ? (
              <span className="la-menu-item done" role="menuitem" aria-disabled>
                <HomeIcon />
                {t('No room left on the home screen')}
              </span>
            ) : (
              <button
                type="button"
                className="la-menu-item"
                role="menuitem"
                onClick={() => {
                  sfx.pop();
                  buzz(10);
                  onAdd?.(menu.id, home[home.length - 1] ?? null);
                  setMenu(null);
                }}
              >
                <HomeIcon />
                {t('Add to home screen')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** A small house, for the menu over a held game. */
function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />
    </svg>
  );
}
