import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import Avatar from '../../components/Avatar';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import { t } from '../../i18n';
import { buzz, sfx } from '../../lib/fx';
import { useHeld } from '../../lib/hold';
import { usePersistentState } from '../../lib/storage';
import { useCrewButton } from '../../lib/turn';
import type { GameProps } from '../types';
import { cleanGlass, newGlass, pass, pour, pourerOf, type Glass } from './logic';

/** How fast the shot glass fills while the button is held (a whole glass in about 4.5 s). */
const RATE = 0.22;

export default function Titanic({ players, exit }: GameProps) {
  const [g, setG] = usePersistentState<Glass>('titanic:game', newGlass(), cleanGlass);
  // While pouring: the level as it rises (stored once the pour ends, or the glass sinks).
  const [live, setLive] = useState<number | null>(null);
  const pouring = useRef<{ from: number; start: number; raf: number } | null>(null);
  const held = useHeld();
  useCrewButton(g.sunk ? null : 'crew');
  const ids = players.map((p) => p.id);
  const who = (id: string | null) => players.find((p) => p.id === id);
  const up = who(pourerOf(g, ids));
  const sunkBy = who(g.sunk);

  const stop = (sinkNow?: number) => {
    const p = pouring.current;
    if (!p) return;
    cancelAnimationFrame(p.raf);
    pouring.current = null;
    const amount = (sinkNow ?? p.from + ((performance.now() - p.start) / 1000) * RATE) - p.from;
    setLive(null);
    const next = pour(g, amount, ids);
    if (next.sunk) {
      sfx.pop();
      buzz([60, 60, 120]);
      setG(next);
    } else setG(pass(next, amount > 0, ids));
  };

  const start = () => {
    if (g.sunk || pouring.current || held) return;
    const from = g.level;
    const begin = performance.now();
    buzz(8);
    const frame = () => {
      const level = Math.min(1, from + ((performance.now() - begin) / 1000) * RATE);
      if (level >= g.sink) return stop(g.sink);
      setLive(level);
      pouring.current!.raf = requestAnimationFrame(frame);
    };
    pouring.current = { from, start: begin, raf: requestAnimationFrame(frame) };
  };
  // Shot-o-Clock (or leaving the screen) ends a pour where it is.
  useEffect(() => {
    if (held) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held]);
  useEffect(() => () => cancelAnimationFrame(pouring.current?.raf ?? 0), []);

  const key = (e: KeyboardEvent, down: boolean) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (down && !e.repeat) start();
    if (!down) stop();
  };

  const level = live ?? g.level;
  return (
    <div className="bd tt">
      {g.sunk && <Finished game="titanic" end />}
      <div className="kc-status">
        {!g.sunk && up && (
          <div className="bd-player">
            <span className="bd-avatar" style={{ background: up.color }}>
              <Avatar name={up.name} color={up.color} photo={up.photo} />
            </span>
            <span className="bd-player-text">
              <span className="bd-player-name">{up.name}</span>
              <span className="bd-player-sub">{t('pours')}</span>
            </span>
          </div>
        )}
      </div>
      <PintGlass level={level} sunk={!!g.sunk} />
      <p className="tt-says center" aria-live="polite">
        {sunkBy ? t('{name} sank it! Chug the whole glass.', { name: sunkBy.name }) : live != null ? t('Pouring…') : t('Hold to pour. Let go when you dare.')}
      </p>
      {g.sunk ? (
        <EndActions again={() => setG(newGlass())} exit={exit} />
      ) : (
        <div className="sticky-action">
          <button
            type="button"
            className={`big-btn big-btn-xl big-btn-primary tt-pour${live != null ? ' on' : ''}`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture?.(e.pointerId);
              start();
            }}
            onPointerUp={() => stop()}
            onPointerCancel={() => stop()}
            onKeyDown={(e) => key(e, true)}
            onKeyUp={(e) => key(e, false)}
            onContextMenu={(e) => e.preventDefault()}
          >
            {t('Hold to pour')}
          </button>
        </div>
      )}
    </div>
  );
}

/** A full pint with a shot glass floating in it: the fuller the shot, the deeper it sits. */
function PintGlass({ level, sunk }: { level: number; sunk: boolean }) {
  // The shot's rim: well above the beer when empty, all but at the surface (y 70) when full; on the bottom once sunk.
  const y = sunk ? 196 : 44 + level * 24;
  return (
    <svg className={`tt-glass${sunk ? ' sunk' : ''}`} viewBox="0 0 160 260" role="img" aria-label={sunk ? t('The shot glass sank') : t('The shot glass is {n}% full', { n: Math.round(level * 100) })}>
      <defs>
        <clipPath id="tt-inside">
          <path d="M22 24h116l-12 222c0 5-4 8-9 8H43c-5 0-9-3-9-8z" />
        </clipPath>
      </defs>
      <g clipPath="url(#tt-inside)">
        <rect x="0" y="70" width="160" height="200" fill="#f2b43a" />
        <rect x="0" y="62" width="160" height="10" fill="#fffaf0" />
        <g className="tt-shot" style={{ transform: `translateY(${y}px) rotate(${sunk ? 14 : 0}deg)` }}>
          <rect x="62" y={46 - level * 40} width="36" height={level * 40 + 2} fill="#cfe9ff" />
          <path d="M58 0h44l-4 48H62z" fill="rgba(255,255,255,.25)" stroke="#151612" strokeWidth="3" strokeLinejoin="round" />
        </g>
      </g>
      <path d="M22 24h116l-12 222c0 5-4 8-9 8H43c-5 0-9-3-9-8z" fill="none" stroke="color-mix(in srgb, var(--ink, #151612) 70%, transparent)" strokeWidth="5" strokeLinejoin="round" />
    </svg>
  );
}
