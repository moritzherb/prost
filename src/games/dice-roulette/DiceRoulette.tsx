import { useEffect, useId, useRef, useState } from 'react';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import Finished from '../../components/Finished';
import { t } from '../../i18n';
import { reducedMotion } from '../../lib/cardFly';
import FeltDice, { THROW_MS } from '../number-flip/FeltDice';
import { buzz, sfx } from '../../lib/fx';
import { usePersistentState } from '../../lib/storage';
import Sheet from '../../components/Sheet';
import { useBarButton, useCrewButton, useTurnStays } from '../../lib/turn';
import type { GameProps } from '../types';
import EndActions from '../../components/EndActions';
import { again, cleanRoulette, CUPS, GLASS_KINDS, isClean, newRoulette, roll, rollerOf, type GlassKind, type Mode, type Roulette } from './logic';
import { useApp } from '../../state/AppState';


export default function DiceRoulette({ players, exit }: GameProps) {
  const known = useApp().knows('dice-roulette');
  const [r, setR] = usePersistentState<Roulette>('dice-roulette:game', newRoulette(), cleanRoulette);
  // The roll is drawn at the tap and shown once the die has stopped.
  const [rolling, setRolling] = useState(false);
  // The die thrown right now (its number is already drawn) and how many throws there have been.
  const [thrown, setThrown] = useState<number | null>(null);
  const [throws, setThrows] = useState(0);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useCrewButton('crew');
  const [sheet, setSheet] = useState(false);
  useBarButton('options', { label: t('Glass & mode'), icon: 'options', run: () => setSheet(true) });
  const ids = players.map((p) => p.id);
  useTurnStays(ids, r.turn, (turn) => setR({ ...r, turn }));
  const who = (id: string) => players.find((p) => p.id === id);
  const up = who(rollerOf(r, ids));
  const last = r.last;
  const by = last ? who(last.by) : undefined;
  const clean = isClean(r) && !rolling;
  const started = r.rolls > 0 || rolling;

  const go = () => {
    if (rolling || clean) return;
    const next = roll(r, ids);
    setRolling(true);
    setThrown(next.last!.n + 1);
    setThrows((n) => n + 1);
    sfx.tick();
    timer.current = window.setTimeout(
      () => {
        // Glasses picked while the die was rolling stay picked.
        setR((cur) => ({ ...next, glass: cur.glass }));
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
      {/* A clean table has an end; the classic game goes on and on and counts from its first roll. */}
      {r.mode === 'clean' ? clean && <Finished game="dice-roulette" end /> : r.rolls > 0 && <Finished game="dice-roulette" />}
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
          : clean
            ? t('Clean table! {name} drank the last cup.', { name: by.name })
            : last.skipped
              ? t('Cup {n} is already empty. Next!', { n: last.n + 1 })
              : last.filled
                ? t('Cup {n} was empty: {name} fills it.', { n: last.n + 1, name: by.name })
                : (r.mode === 'classic' ? t('Cup {n} was full: {name} drinks it and rolls again!', { n: last.n + 1, name: by.name }) : t('Cup {n} was full: {name} drinks it!', { n: last.n + 1, name: by.name }))}
      </p>
      <div className="dr-table">
        <div className="dr-cups">
          {Array.from({ length: CUPS }, (_, i) => (
            <div key={i} className={`dr-cup${last?.n === i && !rolling ? ' hit' : ''}`}>
              <Glass full={r.cups[i]} kind={r.glass} />
              <span className="dr-cup-n">{i + 1}</span>
              <span className="sr-only">{r.cups[i] ? t('full') : t('empty')}</span>
            </div>
          ))}
        </div>
        <FeltDice values={thrown != null ? [thrown] : last ? [last.n + 1] : null} rolls={throws} count={1} />
      </div>
      <Sheet open={sheet} onClose={() => setSheet(false)} title={t('Glass & mode')}>
        <p className="dr-opt-label">{t('Glasses')}</p>
        <div className="dr-opt-row" role="radiogroup" aria-label={t('Glasses')}>
          {GLASS_KINDS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={r.glass === k} className={`tt-mode${r.glass === k ? ' on' : ''}`} onClick={() => setR({ ...r, glass: k })}>
              {kindName(k)}
            </button>
          ))}
        </div>
        <p className="dr-opt-label">{t('Mode')}</p>
        <div className="dr-opt-row" role="radiogroup" aria-label={t('Mode')}>
          {(['classic', 'clean'] as Mode[]).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={r.mode === m} className={`tt-mode${r.mode === m ? ' on' : ''}`} disabled={started && r.mode !== m} onClick={() => !started && setR(newRoulette(m, r.glass))}>
              {m === 'classic' ? t('Classic') : t('Clean table')}
            </button>
          ))}
        </div>
        {started && !known && <p className="tt-mode-note">{t('The mode is fixed once the first die has been rolled.')}</p>}
      </Sheet>
      <div className="tt-foot">
        {clean ? (
          <EndActions again={() => setR(again(r))} exit={exit} />
        ) : (
          <div className="sticky-action">
            <BigButton size="xl" disabled={rolling} onClick={go}>
              {t('Roll')}
            </BigButton>
          </div>
        )}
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
/** The same milky, frosted look inside the top of every glass: a pale opening and an inner ring. */
function FrostRim({ cx, cy, rx, ry }: { cx: number; cy: number; rx: number; ry: number }) {
  return (
    <>
      <ellipse className="dr-frost" cx={cx} cy={cy} rx={rx} ry={ry} fill="rgba(240,248,252,.5)" stroke="rgba(255,255,255,.9)" strokeWidth="1.5" />
      <ellipse cx={cx} cy={cy + ry * 0.12} rx={rx * 0.91} ry={ry * 0.8} fill="none" stroke="rgba(120,160,180,.55)" strokeWidth="1" />
    </>
  );
}

const kindName = (k: GlassKind) => (k === 'tumbler' ? t('Tumbler') : k === 'beer' ? t('Beer') : k === 'wine' ? t('Wine') : t('Water'));

export function Glass({ full, kind }: { full: boolean; kind: GlassKind }) {
  if (kind !== 'tumbler') return <OtherGlass full={full} kind={kind} />;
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
      <path d="M6 12 L16 84 A24 6 0 0 0 64 84 L74 12 A34 7 0 0 1 6 12Z" fill="rgba(190,225,240,.22)" />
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
      <FrostRim cx={40} cy={12} rx={34} ry={7} />
      <path d="M14 22 L21 70" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" opacity=".75" />
      <path d="M66 24 L62 48" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity=".5" />
    </svg>
  );
}

/** A beer mug, a wine glass or a plain water glass: the same table, the same level, another shape. */
function OtherGlass({ full, kind }: { full: boolean; kind: Exclude<GlassKind, 'tumbler'> }) {
  const id = useId().replace(/:/g, '');
  const level = useLevel(full ? 1 : 0);
  const sheen = (
    <linearGradient id={`${id}s`} x1="0" x2="1">
      <stop offset="0" stopColor="#fff" stopOpacity=".55" />
      <stop offset=".2" stopColor="#fff" stopOpacity=".08" />
      <stop offset=".8" stopColor="#fff" stopOpacity=".04" />
      <stop offset="1" stopColor="#fff" stopOpacity=".4" />
    </linearGradient>
  );
  if (kind === 'wine') {
    // Bowl from y 10 to 58 (widest at the top, 22 each side of 40), a stem and a foot.
    const BOT = 58;
    const TOP = 10;
    const y = BOT - level * (BOT - TOP - 14);
    const w = 22 * Math.sqrt(Math.max(0, 1 - ((y - TOP) / (BOT - TOP)) ** 2));
    const bowl = 'M18 10C18 38 27 58 40 58C53 58 62 38 62 10A22 4.2 0 0 1 18 10Z';
    return (
      <svg viewBox="0 0 80 100" className="dr-glass" aria-hidden="true">
        <defs>
          {sheen}
          <linearGradient id={`${id}d`} x1="0" x2="1">
            <stop offset="0" stopColor="#6e0f2a" />
            <stop offset=".4" stopColor="#b3223f" />
            <stop offset="1" stopColor="#5d0c24" />
          </linearGradient>
          <clipPath id={`${id}c`}>
            <path d={bowl} />
          </clipPath>
        </defs>
        <ellipse className="dr-glass-shadow" cx="42" cy="90" rx="26" ry="5.5" />
        <path d={bowl} fill="rgba(190,225,240,.22)" />
        <g clipPath={`url(#${id}c)`}>
          {level > 0.01 && (
            <>
              <rect x="10" y={y} width="60" height="60" fill={`url(#${id}d)`} />
              <ellipse cx="40" cy={y} rx={w} ry={w * 0.16} fill="#c8324f" />
            </>
          )}
        </g>
        <path d="M38.2 58H41.8V84H38.2Z" fill="rgba(210,238,250,.6)" stroke="rgba(255,255,255,.7)" strokeWidth=".8" />
        <ellipse cx="40" cy="85" rx="19" ry="4.2" fill="rgba(210,238,250,.6)" stroke="rgba(255,255,255,.8)" strokeWidth="1" />
        <path d={bowl} fill={`url(#${id}s)`} stroke="rgba(255,255,255,.8)" strokeWidth="1.2" />
        <FrostRim cx={40} cy={10} rx={22} ry={4.2} />
        <path d="M24 18C25 30 29 42 34 50" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity=".7" fill="none" />
      </svg>
    );
  }
  // Beer mug and water glass: straight sides. The mug is shorter, thick, with a handle and foam.
  const mug = kind === 'beer';
  const L = mug ? 14 : 20;
  const R = mug ? 62 : 60;
  const TOP = mug ? 14 : 8;
  const BOT = 80;
  const y = BOT - level * (BOT - TOP - 8);
  const half = (R - L) / 2;
  const mid = (L + R) / 2;
  return (
    <svg viewBox="0 0 80 100" className="dr-glass" aria-hidden="true">
      <defs>
        {sheen}
        <linearGradient id={`${id}d`} x1="0" x2="1">
          {mug ? (
            <>
              <stop offset="0" stopColor="#c47a12" />
              <stop offset=".35" stopColor="#f6bd3e" />
              <stop offset="1" stopColor="#a8650c" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor="#7cc4ee" />
              <stop offset=".4" stopColor="#bfe6fb" />
              <stop offset="1" stopColor="#6fb4e0" />
            </>
          )}
        </linearGradient>
        <clipPath id={`${id}c`}>
          <path d={`M${L} ${TOP}L${L + 2} ${BOT}H${R - 2}L${R} ${TOP}A${half} 3.6 0 0 1 ${L} ${TOP}Z`} />
        </clipPath>
      </defs>
      <ellipse className="dr-glass-shadow" cx="42" cy="90" rx={mug ? 34 : 28} ry="6" />
      {/* The handle starts and ends on the outer wall (butt caps), so the beer never paints over it. */}
      {mug && <path className="dr-handle" d={`M${R} 26C${R + 19} 24 ${R + 19} 64 ${R - 1.3} 64`} fill="none" stroke="rgba(190,225,240,.75)" strokeWidth="5" strokeLinecap="butt" />}
      <path d={`M${L} ${TOP}L${L + 2} ${BOT + 3}Q${mid} ${BOT + 8} ${R - 2} ${BOT + 3}L${R} ${TOP}A${half} 3.6 0 0 1 ${L} ${TOP}Z`} fill="rgba(190,225,240,.22)" />
      <g clipPath={`url(#${id}c)`}>
        {level > 0.01 && (
          <>
            <rect x={L - 2} y={y} width={R - L + 4} height="90" fill={`url(#${id}d)`} />
            <ellipse cx={mid} cy={y} rx={half} ry="2.8" fill={mug ? '#f9d36b' : '#dff3ff'} />
            {mug && level > 0.5 && <ellipse cx={mid} cy={y - 0.6} rx={half - 1} ry="2.5" fill="#fffaf0" opacity=".9" />}
          </>
        )}
      </g>
      <path d={`M${L + 2} ${BOT - 3}Q${mid} ${BOT + 3} ${R - 2} ${BOT - 3}L${R - 2} ${BOT + 3}Q${mid} ${BOT + 8} ${L + 2} ${BOT + 3}Z`} fill="rgba(210,238,250,.55)" />
      <path d={`M${L} ${TOP}L${L + 2} ${BOT + 3}Q${mid} ${BOT + 8} ${R - 2} ${BOT + 3}L${R} ${TOP}A${half} 3.6 0 0 1 ${L} ${TOP}Z`} fill={`url(#${id}s)`} stroke="rgba(255,255,255,.75)" strokeWidth="1.2" strokeLinejoin="round" />
      <FrostRim cx={mid} cy={TOP} rx={half} ry={3.6} />
      <path d={`M${L + 5} ${TOP + 8}L${L + 7} ${BOT - 8}`} stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" />
    </svg>
  );
}
