import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import Stepper from '../../components/Stepper';
import { t } from '../../i18n';
import { reducedMotion } from '../../lib/cardFly';
import { buzz, sfx } from '../../lib/fx';
import { useHeld } from '../../lib/hold';
import { usePersistentState } from '../../lib/storage';
import { useCrewButton } from '../../lib/turn';
import { useShared } from '../../net/shared';
import type { GameProps } from '../types';
import { canSpin, cleanBottle, finish, land, lastSpin, MAX_ROUNDS, MIN_ROUNDS, newBottle, reseat, seatAngle, spin, spinnerOf, tally, turning, validGuestSpin, type Bottle } from './logic';

/** How long the bottle turns (the result is already decided; this is only the show). */
export const SPIN_MS = 4200;
const SPIN_MS_CALM = 700;
const spinMs = () => (reducedMotion() ? SPIN_MS_CALM : SPIN_MS);

interface Person {
  id: string;
  name: string;
  color?: string;
  photo?: string;
}

/* ---------------- One phone ---------------- */

export default function SpinBottle({ players, exit }: GameProps) {
  const [b, setB] = usePersistentState<Bottle | null>('spin-bottle:game', null, cleanBottle);
  const [rounds, setRounds] = usePersistentState<number>('spin-bottle:setup', 0, (r) => (typeof r === 'number' && r >= 0 && r <= MAX_ROUNDS ? r : 0));
  useCrewButton('crew');
  const ids = players.map((p) => p.id);
  const idKey = ids.join();
  // Someone joined or left the table: the circle follows (only between spins).
  useEffect(() => {
    if (b) setB((cur) => (cur ? reseat(cur, ids) : cur));
    // ids is rebuilt every render; idKey says when it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idKey, b && turning(b)]);

  if (!b) return <Setup rounds={rounds} setRounds={setRounds} onStart={() => setB(newBottle(ids, rounds || null))} />;
  const people: Person[] = players;
  if (b.over) return <End b={b} people={people} again={() => setB(newBottle(ids, b.rounds))} exit={exit} />;
  return (
    <Table
      b={b}
      people={people}
      lands
      onSpin={() => setB((cur) => (cur ? spin(cur) : cur))}
      onLand={(n) => setB((cur) => (cur ? land(cur, n) : cur))}
      onFinish={() => setB((cur) => (cur ? finish(cur) : cur))}
      mine
    />
  );
}

/* ---------------- Rooms ---------------- */

interface Shared {
  b: Bottle | null;
}
const guestMove = (cur: Shared, next: Shared, from: string) => !!cur.b && !!next.b && validGuestSpin(cur.b, next.b, from);

export function SpinBottleOnline() {
  const { state, set, room, isHost, myId } = useShared<Shared>('sb', { b: null }, undefined, undefined, guestMove);
  const [rounds, setRounds] = usePersistentState<number>('spin-bottle:setup', 0, (r) => (typeof r === 'number' && r >= 0 && r <= MAX_ROUNDS ? r : 0));
  useCrewButton(!state.b && isHost ? 'room' : null);
  const people: Person[] = room.members;
  const ids = room.members.map((m) => m.id);
  const idKey = ids.join();
  const b = state.b ? cleanBottle(state.b) : null;
  // The host keeps the circle in step with who's in the room.
  useEffect(() => {
    if (isHost && b) set((s) => (s.b ? { b: reseat(s.b, ids) } : s));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, idKey, b && turning(b)]);

  if (!b) {
    if (isHost) return <Setup rounds={rounds} setRounds={setRounds} onStart={() => set({ b: newBottle(ids, rounds || null) })} />;
    const host = room.members.find((m) => m.host)?.name;
    return (
      <div className="bd">
        <div className="connecting">
          <h2 className="bd-title">{t('Spin the Bottle')}</h2>
          <p className="lead">{host ? t('Waiting for {name} to start…', { name: host }) : t('Waiting for the host to start…')}</p>
        </div>
      </div>
    );
  }
  if (b.over) return <End b={b} people={people} again={isHost ? () => set({ b: newBottle(ids, b.rounds) }) : undefined} />;
  return (
    <Table
      b={b}
      people={people}
      lands={isHost}
      // The spinner's own phone, or the host for anyone (say the spinner's phone is off).
      mine={spinnerOf(b) === myId || isHost}
      onSpin={() => set((s) => (s.b ? { b: spin(s.b) } : s))}
      onLand={(n) => set((s) => (s.b ? { b: land(s.b, n) } : s))}
      onFinish={isHost ? () => set((s) => (s.b ? { b: finish(s.b) } : s)) : undefined}
    />
  );
}

/* ---------------- Screens ---------------- */

function Setup({ rounds, setRounds, onStart }: { rounds: number; setRounds: (n: number) => void; onStart: () => void }) {
  return (
    <div className="bd sb-setup">
      <div className="bd-head center">
        <h2 className="bd-title">{t('Spin the Bottle')}</h2>
        <p className="lead">{t('Whoever the bottle points at is up. Then they spin.')}</p>
      </div>
      <Stepper
        label={t('Spins')}
        value={rounds}
        min={0}
        max={MAX_ROUNDS}
        step={MIN_ROUNDS}
        name={(n) => (n ? String(n) : t('No limit'))}
        onChange={setRounds}
      />
      <div className="sticky-action">
        <BigButton size="xl" onClick={onStart}>
          {t('Start')}
        </BigButton>
      </div>
    </div>
  );
}

function Table({ b, people, lands, mine, onSpin, onLand, onFinish }: {
  b: Bottle;
  people: Person[];
  /** This phone finishes the spin (one phone, or a room's host). */
  lands: boolean;
  /** This phone may spin now. */
  mine: boolean;
  onSpin: () => void;
  onLand: (n: number) => void;
  onFinish?: () => void;
}) {
  const held = useHeld();
  const last = lastSpin(b);
  const deg = last?.deg ?? 0;
  const moving = turning(b);
  const who = (id?: string | null) => people.find((p) => p.id === id);

  // The first picture shows where the bottle is (after a reload too); only later changes turn it.
  const [animated, setAnimated] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setAnimated(true));
    return () => cancelAnimationFrame(id);
  }, []);

  // The phone that finishes the spin does so once the bottle has stopped (Shot-o-Clock: after it).
  useEffect(() => {
    if (!lands || !moving || held || !last) return;
    const n = last.n;
    const id = window.setTimeout(() => onLand(n), spinMs() + 150);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lands, moving, held, last?.n]);

  // A few ticks while it turns, then a pop when it lands; on every phone, once per spin.
  const heard = useRef(b.landed);
  useEffect(() => {
    if (b.landed > heard.current) {
      sfx.pop();
      buzz(30);
    }
    heard.current = b.landed;
  }, [b.landed]);
  useEffect(() => {
    if (!moving || !animated || reducedMotion()) return;
    const ids = [300, 650, 1050, 1500, 2050, 2700, 3400].map((ms) => window.setTimeout(() => sfx.tick(), ms));
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [moving, animated, last?.n]);

  const n = b.seats.length;
  const target = !moving && last ? who(last.target) : undefined;
  const spinner = who(spinnerOf(b));
  const may = mine && canSpin(b);
  const ms = spinMs();

  return (
    <div className="bd sb">
      <p className="kicker center sb-count" aria-live="polite">
        {b.rounds ? t('Spin {n} of {total}', { n: Math.min(Math.max(1, b.spins.length), b.rounds), total: b.rounds }) : t('Spin {n}', { n: Math.max(1, b.spins.length) })}
      </p>
      <div className="sb-table" style={{ '--n': n } as CSSProperties}>
        {b.seats.map((id, i) => {
          const p = who(id);
          const a = (seatAngle(i, n) * Math.PI) / 180;
          return (
            <div
              key={id}
              className={`sb-seat${target?.id === id ? ' picked' : ''}${spinner?.id === id && !target ? ' spinner' : ''}`}
              style={{ left: `${50 + 41 * Math.sin(a)}%`, top: `${50 - 41 * Math.cos(a)}%` } as CSSProperties}
            >
              <Avatar name={p?.name ?? '?'} color={p?.color} photo={p?.photo} />
              <span className="sb-seat-name">{p?.name ?? '…'}</span>
            </div>
          );
        })}
        <div
          className="sb-bottle"
          style={{
            transform: `translate(-50%, -50%) rotate(${deg}deg)`,
            transition: animated ? `transform ${ms}ms cubic-bezier(0.15, 0.55, 0.12, 1)` : 'none',
          }}
          aria-hidden="true"
        >
          <BottleArt />
        </div>
      </div>
      <div className="sb-result center" aria-live="polite">
        {moving ? (
          <p className="lead">{t('Spinning…')}</p>
        ) : target ? (
          <>
            <span className="kicker">{t('The bottle points at')}</span>
            <h2 className="bd-title big">{target.name}</h2>
          </>
        ) : (
          <p className="lead">{spinner ? t('{name} spins first.', { name: spinner.name }) : ''}</p>
        )}
      </div>
      <div className="sticky-action stack">
        {may ? (
          <BigButton size="xl" onClick={onSpin}>
            {b.spins.length ? t('Spin again') : t('Spin')}
          </BigButton>
        ) : (
          !moving && spinner && <p className="lead center">{t('{name} spins next.', { name: spinner.name })}</p>
        )}
        {onFinish && !b.rounds && b.landed > 0 && (
          <BigButton variant="glass" onClick={onFinish}>
            {t('Finish')}
          </BigButton>
        )}
      </div>
    </div>
  );
}

function End({ b, people, again, exit }: { b: Bottle; people: Person[]; again?: () => void; exit?: () => void }) {
  const counts = tally(b);
  const order = [...people].filter((p) => b.seats.includes(p.id) || counts[p.id]).sort((x, y) => (counts[y.id] ?? 0) - (counts[x.id] ?? 0));
  const top = counts[order[0]?.id] ?? 0;
  return (
    <div className="bd">
      <Finished game="spin-bottle" end />
      <div className="bd-head center">
        <span className="kicker">{b.landed === 1 ? t('1 spin') : t('{n} spins', { n: b.landed })}</span>
        <h2 className="bd-title big">{t('Bottle down')}</h2>
      </div>
      <ol className="vr-results">
        {order.map((p) => (
          <li key={p.id} className={top && counts[p.id] === top ? 'won' : ''}>
            <span className="pq-dot" style={{ background: p.color }} />
            <span className="vr-results-name">{p.name}</span>
            <span className="vr-results-n">{counts[p.id] ?? 0}</span>
          </li>
        ))}
      </ol>
      <EndActions again={again} exit={exit} />
    </div>
  );
}

/** A bottle lying on the table, neck up (the neck is what points). */
function BottleArt() {
  return (
    <svg viewBox="0 0 40 120" width="100%" height="100%">
      <path d="M15 4h10v6c0 8 3 14 7 20 4 6 5 11 5 18v62c0 4-3 6-6 6H9c-3 0-6-2-6-6V48c0-7 1-12 5-18 4-6 7-12 7-20z" fill="var(--sb-glass, #2f9e6b)" />
      <rect x="14" y="1" width="12" height="6" rx="2" fill="var(--sb-cap, #e0b13c)" />
      <rect x="6" y="62" width="28" height="30" rx="3" fill="rgba(255,255,255,.85)" />
      <path d="M10 40c2-5 4-8 6-10" stroke="rgba(255,255,255,.55)" strokeWidth="3" strokeLinecap="round" fill="none" />
    </svg>
  );
}
