import { lazy, Suspense, useCallback, useMemo, useRef, useState, type TouchEvent as ReactTouchEvent } from 'react';
import { BackIcon } from '../components/Icons';
import { t } from '../i18n';
import { loadPass } from '../hub/loadPass';
import { carry } from '../lib/carry';
import { useLayer } from '../lib/layers';

// The pass loads only once someone swipes towards it: the home screen's own code stays as small.
const PassBody = lazy(() => loadPass().then((m) => ({ default: m.PassBody })));

/** Let go past this share of the width, or this fast (px/ms), and the panel opens or closes. */
const PAST = 0.25;
const FAST = 0.3;

export interface PassPanel {
  /** A finger pulling it in from the left edge of the first page, this much of its width (`going`: lib/carry.ts). */
  follow: (part: number, going?: number) => void;
  /** The finger let go: open or back out of sight. */
  settle: (open: boolean) => void;
  /** Whether a finger's way (moved, fast) should open it. */
  decide: (dx: number, v: number) => boolean;
}

/**
 * The Season Pass left of the first home page, as the iPhone's widgets page sits there: it follows
 * the finger in, settles open or shut, and swipes shut to the left. The same on Android, from the
 * single home page. #/hub/pass shows the same pass without a swipe.
 */
export function usePassPanel() {
  const el = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);

  /** How much of it is in: 0 (out of sight) to 1. */
  const move = useMemo(() => carry((part) => [[el.current, { transform: `translate3d(${(part - 1) * 100}%, 0, 0)` }]]), []);
  /** In sight while it moves (React writes the class anew as it shuts: a class would be gone before it has slid out). */
  const show = (on: boolean) => el.current && (el.current.style.visibility = on ? 'visible' : '');
  const settle = useCallback(
    (to: boolean) => {
      setOpen(to);
      if (!to && !move.at()) return;
      show(true);
      move.rest(to ? 1 : 0, () => show(false));
    },
    [move],
  );
  const api = useMemo<PassPanel>(
    () => ({
      follow: (part, going) => {
        if (!part && !move.at()) return;
        setMounted(true);
        show(true);
        move.follow(part, going);
      },
      settle,
      decide: (dx, v) => (Math.abs(v) > FAST ? v > 0 : dx > (el.current?.clientWidth ?? 1) * PAST),
    }),
    [move, settle],
  );

  useLayer(open, () => settle(false));

  // A finger on the open panel: sideways to the left takes it back with the finger.
  const swipe = useRef<{ x: number; y: number; mode?: 'close' | 'scroll'; dx: number; trail: [number, number][] } | null>(null);
  const handlers = {
    onTouchStart: (e: ReactTouchEvent) => {
      const p = e.touches[0];
      swipe.current = e.touches.length === 1 ? { x: p.clientX, y: p.clientY, dx: 0, trail: [[Date.now(), p.clientX]] } : null;
    },
    onTouchMove: (e: ReactTouchEvent) => {
      const s = swipe.current;
      if (!s) return;
      const x = e.touches[0].clientX;
      const dx = x - s.x;
      const dy = e.touches[0].clientY - s.y;
      if (!s.mode) {
        if (dx < -10 && Math.abs(dx) > Math.abs(dy)) s.mode = 'close';
        else if (Math.abs(dy) > 10 || dx > 10) s.mode = 'scroll';
        else return;
      }
      if (s.mode !== 'close') return;
      s.dx = Math.min(0, dx);
      s.trail.push([Date.now(), x]);
      if (s.trail.length > 6) s.trail.shift();
      move.follow(1 + s.dx / (el.current?.clientWidth ?? 1));
    },
    onTouchEnd: () => {
      const s = swipe.current;
      swipe.current = null;
      if (s?.mode !== 'close') return;
      const [t1, x1] = s.trail[0];
      const [t2, x2] = s.trail[s.trail.length - 1];
      const v = (x2 - x1) / Math.max(1, t2 - t1);
      settle(!(Math.abs(v) > FAST ? v < 0 : -s.dx > (el.current?.clientWidth ?? 1) * PAST));
    },
    onTouchCancel: () => {
      if (swipe.current?.mode === 'close') settle(true);
      swipe.current = null;
    },
  };

  const node = (
    <div
      ref={el}
      className={`pass-panel${open ? ' open' : ''}`}
      role="dialog"
      aria-label={t('Season Pass')}
      aria-hidden={!open}
      inert={!open}
      {...handlers}
    >
      <div className="pass-panel-bar">
        <button type="button" className="pass-panel-home" onClick={() => settle(false)}>
          {t('Home')}
          <span className="pass-panel-chev" aria-hidden="true">
            <BackIcon />
          </span>
        </button>
        <h1 className="pass-panel-title">{t('Season Pass')}</h1>
      </div>
      <div className="pass-panel-scroll">
        {mounted && (
          <Suspense fallback={<div className="pass-panel-loading" aria-busy="true" />}>
            <PassBody />
          </Suspense>
        )}
      </div>
    </div>
  );
  return { api, node, open };
}
