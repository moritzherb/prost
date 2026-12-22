import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type TouchEvent as ReactTouchEvent } from 'react';
import { BackIcon } from '../components/Icons';
import { t } from '../i18n';
import { loadPass } from '../hub/loadPass';
import { setBackHandler } from '../lib/native';

// The pass loads only once someone swipes towards it: the home screen's own code stays as small.
const PassBody = lazy(() => loadPass().then((m) => ({ default: m.PassBody })));

/** Let go past this share of the width, or this fast (px/ms), and the panel opens or closes. */
const PAST = 0.25;
const FAST = 0.3;
const SETTLE = 'transform 0.38s cubic-bezier(0.2, 0.8, 0.25, 1)';

export interface PassPanel {
  /** A finger pulling it in from the left edge of the first page, this far (px). */
  follow: (dx: number) => void;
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
  const openRef = useRef(false);

  const place = (x: string, slide: boolean) => {
    const p = el.current;
    if (!p) return;
    p.style.transition = slide ? SETTLE : 'none';
    p.style.transform = `translate3d(${x}, 0, 0)`;
  };
  const settle = useCallback((to: boolean) => {
    openRef.current = to;
    setOpen(to);
    place(to ? '0' : '-100%', true);
  }, []);
  const api = useMemo<PassPanel>(
    () => ({
      follow: (dx) => {
        if (dx > 0) {
          setMounted(true);
          el.current?.classList.add('moving');
        }
        place(`calc(-100% + ${Math.max(0, dx)}px)`, false);
      },
      settle,
      decide: (dx, v) => (Math.abs(v) > FAST ? v > 0 : dx > (el.current?.clientWidth ?? 1) * PAST),
    }),
    [settle],
  );

  // Shut: Escape, or the phone's back button, close it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && settle(false);
    window.addEventListener('keydown', onKey);
    setBackHandler(() => (openRef.current ? (settle(false), true) : false));
    return () => {
      window.removeEventListener('keydown', onKey);
      setBackHandler(null);
    };
  }, [open, settle]);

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
      place(`${s.dx}px`, false);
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
      onTransitionEnd={() => el.current?.classList.remove('moving')}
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
