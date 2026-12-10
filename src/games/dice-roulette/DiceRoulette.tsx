import { useEffect, useId, useRef, useState } from 'react';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import Finished from '../../components/Finished';
import { t } from '../../i18n';
import { reducedMotion } from '../../lib/cardFly';
import FeltDice, { THROW_MS } from '../number-flip/FeltDice';
import { buzz, sfx } from '../../lib/fx';
import { usePersistentState } from '../../lib/storage';
import { useCrewButton } from '../../lib/turn';
import type { GameProps } from '../types';
import { cleanRoulette, CUPS, newRoulette, roll, rollerOf, type Roulette } from './logic';


export default function DiceRoulette({ players }: GameProps) {
  const [r, setR] = usePersistentState<Roulette>('dice-roulette:game', newRoulette(), cleanRoulette);
  // The roll is drawn at the tap and shown once the die has stopped.
  const [rolling, setRolling] = useState(false);
  // The die thrown right now (its number is already drawn) and how many throws there have been.
  const [thrown, setThrown] = useState<number | null>(null);
  const [throws, setThrows] = useState(0);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useCrewButton('crew');
  const ids = players.map((p) => p.id);
  const who = (id: string) => players.find((p) => p.id === id);
  const up = who(rollerOf(r, ids));
  const last = r.last;
  const by = last ? who(last.by) : undefined;

  const go = () => {
    if (rolling) return;
    const next = roll(r, ids);
    setRolling(true);
    setThrown(next.last!.n + 1);
    setThrows((n) => n + 1);
    sfx.tick();
    timer.current = window.setTimeout(
      () => {
        setR(next);
        setRolling(false);
        setThrown(null);
        sfx.pop();
        buzz(next.last?.filled ? 20 : [30, 40, 30]);
      },
      reducedMotion() ? 150 : THROW_MS,
    );
  };

  return (
    <div className="bd dr">
      {r.rolls > 0 && <Finished game="dice-roulette" />}
      <div className="kc-status">
        {up && (
          <div className="bd-player">
            <span className="bd-avatar" style={{ background: up.color }}>
              <Avatar name={up.name} color={up.color} photo={up.photo} />
            </span>
            <span className="bd-player-text">
              <span className="bd-player-name">{up.name}</span>
              <span className="bd-player-sub">{t('rolls')}</span>
            </span>
          </div>
        )}
      </div>
      <p className="dr-says center" aria-live="polite">
        {rolling || !last || !by
          ? ' '
          : last.filled
            ? t('Cup {n} was empty: {name} fills it.', { n: last.n + 1, name: by.name })
            : t('Cup {n} was full: {name} drinks it!', { n: last.n + 1, name: by.name })}
      </p>
      <div className="dr-table">
        <div className="dr-cups">
          {Array.from({ length: CUPS }, (_, i) => (
            <div key={i} className={`dr-cup${last?.n === i && !rolling ? ' hit' : ''}`}>
              <Glass full={r.cups[i]} />
              <span className="dr-cup-n">{i + 1}</span>
              <span className="sr-only">{r.cups[i] ? t('full') : t('empty')}</span>
            </div>
          ))}
        </div>
        <FeltDice values={thrown != null ? [thrown] : last ? [last.n + 1] : null} rolls={throws} />
      </div>
      <div className="sticky-action">
        <BigButton size="xl" disabled={rolling} onClick={go}>
          {t('Roll')}
        </BigButton>
      </div>
    </div>
  );
}

/** How full the glass shows, 0 to 1, easing to where it should be (poured or drunk). */
function useLevel(target: number) {
  const [level, setLevel] = useState(target);
  const at = useRef(target);
  useEffect(() => {
    if (reducedMotion()) {
      at.current = target;
      setLevel(target);
      return;
    }
    const from = at.current;
    const start = performance.now();
    const ms = 650;
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      at.current = from + (target - from) * (1 - (1 - k) ** 3);
      setLevel(at.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return level;
}

/**
 * A tumbler seen from a little above: thick glass, a rim you can see into, a base that bends the
 * light, the drink with its surface and foam, and a shadow on the table.
 */
function Glass({ full }: { full: boolean }) {
  const id = useId().replace(/:/g, '');
  const level = useLevel(full ? 1 : 0);
  const TOP = 12;
  const BOT = 78;
  const y = BOT - level * (BOT - TOP - 10);
  const w = 31 - ((y - TOP) * 10) / (BOT - TOP);
  const body = `M${40 - w} ${y} L19 ${BOT} A21 4 0 0 0 61 ${BOT} L${40 + w} ${y} A${w} ${w * 0.18} 0 0 1 ${40 - w} ${y}Z`;
  return (
    <svg viewBox="0 0 80 100" className="dr-glass" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}s`} x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset=".18" stopColor="#fff" stopOpacity=".08" />
          <stop offset=".8" stopColor="#fff" stopOpacity=".04" />
          <stop offset="1" stopColor="#fff" stopOpacity=".4" />
        </linearGradient>
        <linearGradient id={`${id}d`} x1="0" x2="1">
          <stop offset="0" stopColor="#c47a12" />
          <stop offset=".35" stopColor="#f6bd3e" />
          <stop offset=".75" stopColor="#e19a1f" />
          <stop offset="1" stopColor="#a8650c" />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <path d={`M9 ${TOP} L19 ${BOT} A21 4 0 0 0 61 ${BOT} L71 ${TOP}Z`} />
        </clipPath>
      </defs>
      <ellipse className="dr-glass-shadow" cx="44" cy="90" rx="32" ry="6.5" />
      {/* the outer glass, behind the drink */}
      <path d="M6 12 L16 84 A24 6 0 0 0 64 84 L74 12Z" fill="rgba(190,225,240,.22)" />
      <g clipPath={`url(#${id}c)`}>
        {level > 0.01 && (
          <>
            <path d={body} fill={`url(#${id}d)`} />
            <ellipse cx="40" cy={y} rx={w} ry={w * 0.18} fill="#f9d36b" />
            {level > 0.55 && <ellipse cx="40" cy={y - 0.4} rx={w - 1.5} ry={(w - 1.5) * 0.15} fill="#fffaf0" opacity=".9" />}
          </>
        )}
      </g>
      {/* thick base */}
      <path d="M16 84 A24 6 0 0 0 64 84 L62.5 78 A21 4 0 0 1 17.5 78Z" fill="rgba(210,238,250,.55)" />
      {/* sheen down both sides, and the rim */}
      <path d="M6 12 L16 84 A24 6 0 0 0 64 84 L74 12 A34 7 0 0 1 6 12Z" fill={`url(#${id}s)`} stroke="rgba(255,255,255,.75)" strokeWidth="1.2" strokeLinejoin="round" />
      <ellipse cx="40" cy="12" rx="34" ry="7" fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="1.6" />
      <ellipse cx="40" cy="12.8" rx="31" ry="5.6" fill="none" stroke="rgba(120,160,180,.55)" strokeWidth="1" />
      <path d="M14 22 L21 70" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" opacity=".75" />
      <path d="M66 24 L62 48" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity=".5" />
    </svg>
  );
}
