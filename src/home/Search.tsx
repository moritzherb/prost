import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import SearchPill from '../components/SearchPill';
import { GAMES } from '../games/registry';
import { CATEGORIES, type GameDefinition } from '../games/types';
import { t } from '../i18n';
import { carry } from '../lib/carry';
import { useLayer } from '../lib/layers';
import { useTopTint } from '../lib/useTopTint';
import { GameApp } from './AppIcon';
import { searchGames } from './search-logic';

/** Where the search is when it's away: this far above its place, and faded out (px). */
const AWAY = -70;
/** How much of the finger's way it comes down, and how little further it gives past its place. */
const GIVE = 0.8;
const PAST = 14;
/** Pushed up this far, or quickly, it goes away. */
const PUSHED = -30;

export interface SearchPull {
  /** The finger has pulled home down this far. */
  follow(dy: number): void;
  /** Let go: far enough down (and `open` wanted) it opens, else it goes back up. */
  letGo(open: boolean): void;
}

/**
 * Searching the games the iPhone's way (Spotlight, pulled down over the home screen, the field at
 * the top; Android searches in its drawer). Before typing it suggests the recent games. Pushing it
 * back up puts it away, as on the phone; so do Cancel and Escape.
 *
 * It stands ready out of sight: the finger brings the search itself, veil, field and suggestions.
 * Built only as the finger let go, it stood still for five pictures on an iPhone and then jumped.
 */
export default function Search({ suggestions, ref }: { suggestions: GameDefinition[]; ref?: Ref<SearchPull> }) {
  const [state, setState] = useState<'away' | 'moving' | 'open'>('away');
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const open = state === 'open';
  /** Where the finger has it (it is drawn a little ahead of that). */
  const pulled = useRef(AWAY);

  /** All of it at `y` px from its place: field and games move, the veil only fades (it never slides over home). */
  const move = useMemo(
    () =>
      carry((y) => {
        const transform = `translateY(${y}px)`;
        return [
          [root.current, { opacity: Math.min(1, Math.max(0, 1 - y / AWAY)) }],
          [bar.current, { transform }],
          [body.current, { transform }],
        ];
      }),
    [],
  );
  useEffect(() => move.put(AWAY), [move]);
  useTopTint(root, state !== 'away');

  /** Away upwards and fading (from wherever the finger left it). */
  const close = useCallback(() => {
    setState('moving');
    move.rest(
      AWAY,
      () => {
        setState('away');
        setQuery('');
        if (body.current) body.current.scrollTop = 0;
      },
      260,
    );
    // The keyboard goes a moment later: an iPhone busy with it shows the first pictures of this late.
    window.setTimeout(() => input.current?.blur(), 60);
  }, [move]);

  useImperativeHandle(
    ref,
    () => ({
      follow(dy) {
        setState('moving');
        const y = (pulled.current = AWAY + Math.max(0, dy) * GIVE);
        move.follow(y < 0 ? y : PAST * (1 - Math.exp(-y / PAST)));
      },
      letGo(wanted) {
        if (!wanted || pulled.current < 0) return close();
        move.rest(0, undefined, 260);
        setState('open');
      },
    }),
    [move, close],
  );

  useEffect(() => {
    // Without scrolling: an iPhone would push the page up to show the field (it's at the top anyway).
    if (open) input.current?.focus({ preventScroll: true });
  }, [open]);
  useLayer(open, close, root);

  // Pushed up with the finger: it follows, and fades; let go far (or fast) enough, it's put away.
  // Not while the results still scroll down (then it's their scroll); nothing scrolls behind it.
  useEffect(() => {
    const el = root.current;
    if (!el || !open) return;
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
        window.setTimeout(() => input.current?.blur(), 60);
      }
      e.preventDefault();
      start.dy = Math.min(0, dy + 8);
      move.follow(start.dy);
    };
    const onEnd = () => {
      const s = start;
      start = null;
      if (!s?.on) return;
      const fast = -s.dy / Math.max(1, Date.now() - s.t) > 0.5;
      if (s.dy < PUSHED || fast) return close();
      move.rest(0, undefined, 260);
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
  }, [close, move, open]);

  const typed = query.trim();
  const shown = typed ? searchGames(query, GAMES, (g) => [t(g.name), t(g.tagline), ...g.categories.map((c) => t(CATEGORIES.find((x) => x.id === c)?.label ?? ''))]) : suggestions;

  return (
    <div ref={root} className={`sheet-backdrop os-search${open ? ' open' : ''}`} role="dialog" aria-modal="true" aria-label={t('Search')} inert={state === 'away'} onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="os-search-bar" ref={bar}>
        <SearchPill ref={input} placeholder={t('Search games')} value={query} onChange={(e) => setQuery(e.target.value)} onClear={() => setQuery('')} />
        <button type="button" className="os-search-cancel" onClick={close}>
          {t('Cancel')}
        </button>
      </div>
      <div ref={body} className="os-search-body" onClick={(e) => e.target === e.currentTarget && close()}>
        <h2 className="os-search-h">{typed ? t('Games') : t('Suggestions')}</h2>
        {shown.length ? (
          <div className="os-grid">
            {shown.map((g) => (
              <GameApp key={g.id} game={g} />
            ))}
          </div>
        ) : (
          <p className="os-search-none">{t('No game called “{q}”', { q: typed })}</p>
        )}
      </div>
    </div>
  );
}
