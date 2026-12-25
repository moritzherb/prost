import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import SearchPill from '../components/SearchPill';
import { GAMES } from '../games/registry';
import { CATEGORIES, type GameDefinition } from '../games/types';
import { t } from '../i18n';
import { useLayer } from '../lib/layers';
import { glide, SETTLE } from '../lib/tween';
import { useTopTint } from '../lib/useTopTint';
import { GameApp } from './AppIcon';
import { searchGames } from './search-logic';

/** Pushing the search up this far (px), or quickly, puts it away. */
const AWAY = 70;

/**
 * Searching the games the iPhone's way (Spotlight, pulled down over the home screen, the field at
 * the top; Android searches in its drawer). Before typing it suggests the recent games. Pushing it
 * back up puts it away, as on the phone; so do Cancel and Escape.
 */
export default function Search({ suggestions, pulledBy, onClose }: { suggestions: GameDefinition[]; pulledBy?: number; onClose: () => void }) {
  const pulled = pulledBy != null;
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);

  /** Where the field and the games are (`dy` up) and how much of the veil shows; where a glide set off
   *  to there, and what stops it (if one runs), saying how far it got. */
  const at = useRef({ dy: 0, fade: 1 });
  const from = useRef(at.current);
  const gliding = useRef<(() => number) | null>(null);
  /** The field and the games `dy` up, the veil behind them at `fade` (it fades in place: never
   *  slides over home). At once, or gliding there for `ms`. */
  const place = (dy: number, fade: number, ms = 0, done?: () => void) => {
    const el = root.current;
    if (!el) return;
    if (gliding.current) {
      const k = gliding.current();
      at.current = { dy: from.current.dy + (at.current.dy - from.current.dy) * k, fade: from.current.fade + (at.current.fade - from.current.fade) * k };
      gliding.current = null;
    }
    from.current = at.current;
    at.current = { dy, fade };
    const parts = [bar.current, body.current].filter((p) => !!p);
    el.style.opacity = fade < 1 ? String(fade) : '';
    for (const part of parts) part.style.transform = dy ? `translateY(${dy}px)` : '';
    if (!ms) return;
    const up = (d: number) => ({ transform: `translateY(${d}px)` });
    gliding.current = glide([[el, { opacity: from.current.fade }, { opacity: fade }], ...parts.map((p): [Element, Keyframe, Keyframe] => [p, up(from.current.dy), up(dy)])], ms, SETTLE, done);
  };
  useTopTint(root);
  useEffect(() => () => void gliding.current?.(), []);

  /** Away upwards and fading (from wherever the finger left it), then gone. */
  const close = useCallback(() => {
    const el = root.current;
    if (leaving.current) return;
    leaving.current = true;
    if (!el) return onClose();
    input.current?.blur();
    el.style.pointerEvents = 'none';
    place(-70, 0, 220, onClose);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  // Pulled down past its place: the field starts where the pulled one is and glides up with it.
  useLayoutEffect(() => {
    if (pulledBy) bar.current?.animate([{ transform: `translateY(${pulledBy}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.2, 0.85, 0.25, 1)' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Without scrolling: an iPhone would push the page up to show the field (it's at the top anyway).
    input.current?.focus({ preventScroll: true });
  }, []);
  useLayer(true, close, root);

  // Pushed up with the finger: it follows, and fades; let go far (or fast) enough, it's put away.
  // Not while the results still scroll down (then it's their scroll); nothing scrolls behind it.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let start: { y: number; t: number; on: boolean; dy: number } | null = null;
    const onStart = (e: TouchEvent) => {
      const b = body.current;
      const scrolls = !!b && b.contains(e.target as Node) && b.scrollTop + b.clientHeight < b.scrollHeight - 1;
      start = e.touches.length === 1 && !scrolls ? { y: e.touches[0].clientY, t: Date.now(), on: false, dy: 0 } : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const dy = e.touches[0].clientY - start.y;
      if (!start.on) {
        if (dy > -8) return;
        start.on = true;
        input.current?.blur();
      }
      e.preventDefault();
      start.dy = Math.min(0, dy + 8);
      place(start.dy, Math.max(0, 1 + start.dy / 220));
    };
    const onEnd = () => {
      const s = start;
      start = null;
      if (!s?.on) return;
      const fast = -s.dy / Math.max(1, Date.now() - s.t) > 0.5;
      if (-s.dy > AWAY || fast) return close();
      place(0, 1, 250);
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [close]);

  const found = searchGames(query, GAMES, (g) => [t(g.name), t(g.tagline), ...g.categories.map((c) => t(CATEGORIES.find((x) => x.id === c)?.label ?? ''))]);
  const shown = query.trim() ? found : suggestions;

  return (
    <div ref={root} className={`sheet-backdrop os-search${pulled ? ' pulled' : ''}`} role="dialog" aria-modal="true" aria-label={t('Search')} onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="os-search-bar" ref={bar}>
        <SearchPill ref={input} placeholder={t('Search games')} value={query} onChange={(e) => setQuery(e.target.value)} onClear={() => setQuery('')} />
        <button type="button" className="os-search-cancel" onClick={close}>
          {t('Cancel')}
        </button>
      </div>
      <div ref={body} className="os-search-body" onClick={(e) => e.target === e.currentTarget && close()}>
        <h2 className="os-search-h">{query.trim() ? t('Games') : t('Suggestions')}</h2>
        {shown.length ? (
          <div className="os-grid">
            {shown.map((g) => (
              <GameApp key={g.id} game={g} />
            ))}
          </div>
        ) : (
          <p className="os-search-none">{t('No game called “{q}”', { q: query.trim() })}</p>
        )}
      </div>
    </div>
  );
}
