import { useEffect, useRef, useState } from 'react';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import Finished from '../../components/Finished';
import { t } from '../../i18n';
import { reducedMotion } from '../../lib/cardFly';
import { buzz, sfx } from '../../lib/fx';
import { usePersistentState } from '../../lib/storage';
import { useCrewButton } from '../../lib/turn';
import type { GameProps } from '../types';
import { cleanRoulette, CUPS, newRoulette, roll, rollerOf, type Roulette } from './logic';

/** How long the die tumbles (the number is already drawn). */
const ROLL_MS = 800;

export default function DiceRoulette({ players }: GameProps) {
  const [r, setR] = usePersistentState<Roulette>('dice-roulette:game', newRoulette(), cleanRoulette);
  // The roll is drawn at the tap and shown once the die has stopped.
  const [rolling, setRolling] = useState(false);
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
    sfx.tick();
    timer.current = window.setTimeout(
      () => {
        setR(next);
        setRolling(false);
        sfx.pop();
        buzz(next.last?.filled ? 20 : [30, 40, 30]);
      },
      reducedMotion() ? 150 : ROLL_MS,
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
      <div className="dr-die-wrap">
        <Die n={last && !rolling ? last.n + 1 : null} rolling={rolling} />
      </div>
      <p className="dr-says center" aria-live="polite">
        {rolling || !last || !by
          ? ' '
          : last.filled
            ? t('Cup {n} was empty: {name} fills it.', { n: last.n + 1, name: by.name })
            : t('Cup {n} was full: {name} drinks it!', { n: last.n + 1, name: by.name })}
      </p>
      <div className="dr-cups">
        {Array.from({ length: CUPS }, (_, i) => (
          <div key={i} className={`dr-cup${r.cups[i] ? ' full' : ''}${last?.n === i && !rolling ? ' hit' : ''}`}>
            <Cup />
            <span className="dr-cup-n">{i + 1}</span>
            <span className="sr-only">{r.cups[i] ? t('full') : t('empty')}</span>
          </div>
        ))}
      </div>
      <div className="sticky-action">
        <BigButton size="xl" disabled={rolling} onClick={go}>
          {t('Roll')}
        </BigButton>
      </div>
    </div>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]],
};

function Die({ n, rolling }: { n: number | null; rolling: boolean }) {
  return (
    <svg className={`dr-die${rolling ? ' rolling' : ''}`} viewBox="0 0 100 100" role="img" aria-label={n ? String(n) : t('Die')}>
      <rect x="4" y="4" width="92" height="92" rx="20" fill="#fff" stroke="#151612" strokeWidth="5" />
      {n ? PIPS[n].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="8.5" fill="#151612" />) : <text x="50" y="66" textAnchor="middle" fontSize="46" fontWeight="900" fill="#151612">?</text>}
    </svg>
  );
}

function Cup() {
  return (
    <svg viewBox="0 0 60 70" className="dr-cup-art" aria-hidden="true">
      <path className="dr-cup-drink" d="M10 22h40l-4 40c0 3-2 5-5 5H19c-3 0-5-2-5-5z" />
      <path className="dr-cup-foam" d="M9 14c3-5 9-6 13-3 3-4 10-4 13 0 4-3 11-2 15 3v8H10z" />
      <path className="dr-cup-glass" d="M8 6h44l-5 57c0 4-3 6-6 6H19c-3 0-6-2-6-6z" />
    </svg>
  );
}
