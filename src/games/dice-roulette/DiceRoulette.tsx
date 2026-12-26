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

/** The same milky, frosted look inside the top of every glass: a pale opening and an inner ring. */
function FrostRim({ cx, cy, rx, ry }: { cx: number; cy: number; rx: number; ry: number }) {
  return (
    <>
      <ellipse className="dr-frost" cx={cx} cy={cy} rx={rx} ry={ry} fill="rgba(240,248,252,.34)" stroke="rgba(255,255,255,.9)" strokeWidth="1.5" />
      <ellipse cx={cx} cy={cy + ry * 0.12} rx={rx * 0.91} ry={ry * 0.8} fill="none" stroke="rgba(120,160,180,.55)" strokeWidth="1" />
    </>
  );
}

const kindName = (k: GlassKind) => (k === 'tumbler' ? t('Tumbler') : k === 'beer' ? t('Beer') : k === 'wine' ? t('Wine') : t('Water'));

export function Glass({ full, kind }: { full: boolean; kind: GlassKind }) {
  return kind === 'wine' ? <WineGlass full={full} /> : <StraightGlass full={full} kind={kind} />;
}

const Sheen = ({ id }: { id: string }) => (
  <linearGradient id={id} x1="0" x2="1">
    <stop offset="0" stopColor="#fff" stopOpacity=".55" />
    <stop offset=".18" stopColor="#fff" stopOpacity=".08" />
    <stop offset=".8" stopColor="#fff" stopOpacity=".04" />
    <stop offset="1" stopColor="#fff" stopOpacity=".4" />
  </linearGradient>
);

function WineGlass({ full }: { full: boolean }) {
  const id = useId().replace(/:/g, '');
  const level = useLevel(full ? 1 : 0);
  // Bowl from y 10 to 58 (widest at the top, 22 each side of 40), a stem and a foot.
  const BOT = 58;
  const TOP = 10;
  const y = BOT - level * (BOT - TOP - 14);
  const w = 22 * Math.sqrt(Math.max(0, 1 - ((y - TOP) / (BOT - TOP)) ** 2));
  const bowl = 'M18 10C18 38 27 58 40 58C53 58 62 38 62 10A22 4.2 0 0 1 18 10Z';
  return (
    <svg viewBox="0 0 80 100" className="dr-glass" aria-hidden="true">
      <defs>
        <Sheen id={`${id}s`} />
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

/**
 * The glasses with straight sides, each as three rings seen from a little above: the rim, the floor
 * inside, and the foot it stands on. Between the floor and the foot the glass is solid. The lower a
 * ring, the rounder it looks, as in life. `wall` is how thick the sides are.
 */
interface Ring {
  y: number;
  rx: number;
  ry: number;
}
const SHAPES: Record<Exclude<GlassKind, 'wine'>, { mid: number; wall: number; rim: Ring; floor: Ring; foot: Ring; drink: string[]; surface: string; foam?: boolean }> = {
  tumbler: { mid: 40, wall: 3, rim: { y: 12, rx: 34, ry: 7 }, floor: { y: 73, rx: 21.5, ry: 5.6 }, foot: { y: 84, rx: 24, ry: 6.4 }, drink: ['#c47a12', '#f6bd3e', '#a8650c'], surface: '#f9d36b', foam: true },
  beer: { mid: 38, wall: 3, rim: { y: 14, rx: 24, ry: 4.6 }, floor: { y: 73, rx: 18.5, ry: 5 }, foot: { y: 84, rx: 22, ry: 5.8 }, drink: ['#c47a12', '#f6bd3e', '#a8650c'], surface: '#f9d36b', foam: true },
  water: { mid: 40, wall: 1.8, rim: { y: 8, rx: 20, ry: 4 }, floor: { y: 77.5, rx: 15.8, ry: 4.4 }, foot: { y: 84.5, rx: 18, ry: 5 }, drink: ['#7cc4ee', '#bfe6fb', '#6fb4e0'], surface: '#dff3ff' },
};

function StraightGlass({ full, kind }: { full: boolean; kind: Exclude<GlassKind, 'wine'> }) {
  const id = useId().replace(/:/g, '');
  const level = useLevel(full ? 1 : 0);
  const { mid, wall, rim, floor, foot, drink, surface, foam } = SHAPES[kind];
  // The drink's surface: a ring on its way from the floor to a little under the rim.
  const k = level * 0.86;
  const on = (a: number, b: number) => a + (b - a) * k;
  const top: Ring = { y: on(floor.y, rim.y), rx: on(floor.rx, rim.rx - wall), ry: on(floor.ry, rim.ry) };
  /** Straight sides between two rings, closed along the near edge of the lower and the far one of the upper. */
  const sides = (a: Ring, b: Ring) => `M${mid - a.rx} ${a.y}L${mid - b.rx} ${b.y}A${b.rx} ${b.ry} 0 0 0 ${mid + b.rx} ${b.y}L${mid + a.rx} ${a.y}A${a.rx} ${a.ry} 0 0 0 ${mid - a.rx} ${a.y}Z`;
  const outer = sides(rim, foot);
  return (
    <svg viewBox="0 0 80 100" className="dr-glass" aria-hidden="true">
      <defs>
        <Sheen id={`${id}s`} />
        <linearGradient id={`${id}d`} x1="0" x2="1">
          <stop offset="0" stopColor={drink[0]} />
          <stop offset=".35" stopColor={drink[1]} />
          <stop offset="1" stopColor={drink[2]} />
        </linearGradient>
        {/* The hollow gets darker towards the far wall; the solid foot catches the light. */}
        <linearGradient id={`${id}f`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#3f5560" stopOpacity=".5" />
          <stop offset="1" stopColor="#dff1fa" stopOpacity=".5" />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="0" x2="1">
          <stop offset="0" stopColor="#eaf7fd" stopOpacity=".85" />
          <stop offset=".3" stopColor="#a9c6d3" stopOpacity=".5" />
          <stop offset=".62" stopColor="#f4fbff" stopOpacity=".8" />
          <stop offset="1" stopColor="#b4d0dc" stopOpacity=".65" />
        </linearGradient>
      </defs>
      <ellipse className="dr-glass-shadow" cx={mid + 3} cy="90" rx={foot.rx + 9} ry="6.2" />
      {/* The handle starts and ends on the outer wall (butt caps), so the beer never paints over it. */}
      {kind === 'beer' && <path className="dr-handle" d="M62 26C81 24 81 64 60.7 64" fill="none" stroke="rgba(190,225,240,.75)" strokeWidth="5" strokeLinecap="butt" />}
      <path d={outer} fill="rgba(190,225,240,.2)" />
      <path d={sides(floor, foot)} fill={`url(#${id}b)`} />
      <ellipse className="dr-floor" cx={mid} cy={floor.y} rx={floor.rx} ry={floor.ry} fill={`url(#${id}f)`} stroke="rgba(255,255,255,.85)" strokeWidth="1.1" />
      {level > 0.01 && (
        <>
          <path d={sides(top, floor)} fill={`url(#${id}d)`} />
          <ellipse cx={mid} cy={top.y} rx={top.rx} ry={top.ry} fill={surface} />
          {foam && level > 0.55 && <ellipse cx={mid} cy={top.y - 0.4} rx={top.rx - 1.5} ry={top.ry * 0.82} fill="#fffaf0" opacity=".9" />}
          {/* The floor's near edge shows through the drink too. */}
          <path d={`M${mid - floor.rx} ${floor.y}A${floor.rx} ${floor.ry} 0 0 0 ${mid + floor.rx} ${floor.y}`} fill="none" stroke="rgba(255,255,255,.6)" strokeWidth="1.1" />
        </>
      )}
      <path d={outer} fill={`url(#${id}s)`} stroke="rgba(255,255,255,.75)" strokeWidth="1.2" strokeLinejoin="round" />
      <FrostRim cx={mid} cy={rim.y} rx={rim.rx} ry={rim.ry} />
      <path d={`M${mid - rim.rx + 7.5} ${rim.y + 11}L${mid - foot.rx + 6} ${floor.y - 9}`} stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" />
    </svg>
  );
}
