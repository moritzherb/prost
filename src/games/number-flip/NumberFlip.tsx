import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import Finished from '../../components/Finished';
import { t, tx } from '../../i18n';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { shake } from '../../lib/cardFly';
import Bump from '../../components/Bump';
import { load, save } from '../../lib/storage';
import { unlocked, type FeatureId } from '../../premium/catalog';
import Collection from '../../premium/Collection';
import PresetShelf from '../../premium/PresetShelf';
import { listPresets } from '../../premium/presets';
import { allowedSetup, challengeKey, cleanChallenge, teamsActive, FREE_TIME, ROUNDS, SIZES, standings, teamsOf, teamTotals, TIME, type Challenge, type NfSetup } from './premium';
import ChallengeEditor from './ChallengeEditor';
import { Locked } from '../../premium/PremiumLock';
import { useEntitlements } from '../../premium/store';
import { useApp, type Player } from '../../state/AppState';
import type { GameProps } from '../types';
import {
  canGrow,
  canMove,
  dailyRolls,
  flaps,
  isMove,
  LIVES,
  loseLives,
  MODE_FEATURE,
  MODES,
  oneDieAllowed,
  ranking,
  rollDie,
  score,
  sum,
  TIME_LIMIT,
  today,
  type BoardSize,
  type Mode,
} from './logic';
import FeltDice, { THROW_MS } from './FeltDice';

/** The box in 3D: three.js, loaded on its own when the game opens (kept once it's there). */
let box3d: typeof import('./Box3DView') | null = null;
const loadBox3D = () => import('./Box3DView').then((mod) => (box3d = mod));
const Box3DLazy = lazy(loadBox3D);

/** Whether this phone draws 3D (WebGL); asked once. */
let webgl: boolean | null = null;
function canDraw3D() {
  if (webgl == null) {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      webgl = !!gl;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      webgl = false;
    }
  }
  return webgl;
}
import { woodVars } from './wood';
import { useCrewButton } from '../../lib/turn';
import Glyph from '../../components/Glyph';
import type { GlyphName } from '../../lib/glyphs';

type Setup = NfSetup;

/** Boxes of 10–12 flaps lie in two rows (the flat box) and look like the 12 one; up to 9, one row. */
const sizeClass = (size: number) => (size > 9 ? 'size-12' : 'size-9');
const rowsOf = (size: number) => (size > 9 ? [flaps(size).slice(0, Math.ceil(size / 2)), flaps(size).slice(Math.ceil(size / 2))] : [flaps(size)]);

/** A saved challenge by its preset id, checked (null: gone or not playable). */
const challengeById = (id: string | undefined) => {
  const p = id ? listPresets('number-flip', 'challenge').find((x) => x.id === id) : null;
  return p ? cleanChallenge(p.data) : null;
};

const CHALLENGE_SPEC = { game: 'number-flip', kind: 'challenge', data: cleanChallenge };

/** The square box is for exactly 4 players. */
const squareFor = (setup: Setup, players: number) => !!setup.square && players === 4;

/** The 4 players mode sits with the modes in the setup, but is a box rather than a rule set: it plays classic. */
type Pick = Mode | 'four';
const PICKS: Pick[] = [...MODES, 'four'];

const MODE_INFO: Record<Pick, { name: string; text: string; icon: GlyphName }> = {
  four: { name: tx('4 players'), text: tx('One square box, a row of flaps on each side. It turns to whoever is up. Lowest score wins the round.'), icon: 'group' },
  classic: { name: tx('Classic'), text: tx('Everyone plays one box a round. Lowest score wins the round.'), icon: 'dice' },
  tournament: { name: tx('Tournament'), text: tx('Scores add up over the rounds. Lowest total wins.'), icon: 'trophy' },
  survival: { name: tx('Survival'), text: tx('3 lives each. The highest score of a round loses one. Last one standing wins.'), icon: 'heart' },
  daily: { name: tx('Daily challenge'), text: tx('Today’s dice, the same for everyone who plays today. One box each: beat the others, and your best.'), icon: 'calendar' },
  time: { name: tx('Time attack'), text: tx('45 seconds for your whole box. Whatever is still open when time runs out counts.'), icon: 'timer' },
  challenge: { name: tx('Challenges'), text: tx('Your own row of dice: everyone plays the same rolls. Make one, or load one a friend shared.'), icon: 'target' },
};

/** One player's box this round. */
interface Box {
  open: number[];
  dice: number[] | null;
  rolling: boolean;
  picked: number[];
  /** Rolls so far (the daily dice, and a challenge's, go by it). */
  rolls: number;
  /** Over: no move left, all shut, or out of time. */
  over: boolean;
  /** Time attack: when the clock started (the first roll). */
  started: number | null;
}

const freshBox = (size: BoardSize): Box => ({ open: flaps(size), dice: null, rolling: false, picked: [], rolls: 0, over: false, started: null });

interface Match {
  setup: Setup;
  /** A challenge's dice, played in order (null: random, or the day's). */
  fixed: [number, number][] | null;
  round: number;
  /** Who plays this round, in order (survival: the ones still in). */
  order: string[];
  turn: number;
  box: Box;
  /** Each round's scores, per player. */
  scores: Record<string, number>[];
  lives: Record<string, number>;
  /** The square box: each player's flaps as they left them this round. */
  rows: Record<string, number[]>;
  /** Between turns, after the round, after the game. */
  phase: 'turn' | 'handover' | 'round' | 'over';
}

/** The four sides of the square box: blue, green, red, yellow. */
const SIDE_COLORS = ['#4f8bff', '#37c978', '#ff5a4e', '#ffc83d'];

const ROLL_MS = THROW_MS + 60;
/** A flap falling into the box, and the next one after it (ms). */
const FALL_MS = 640;
const STAGGER = 90;
/** No move left: the standing flaps' shiver (kept in step with box3d.ts), then the turn ends. */
const SHIVER_MS = 900;
const SHIVER_STAGGER = 40;

export default function NumberFlip({ players }: GameProps) {
  const known = useApp().knows('number-flip');
  const [setup, setSetup] = useState<Setup>(() => load<Setup>('number-flip-setup', { mode: 'classic', size: 9, level: 'normal', rounds: 5 }));
  const [m, setM] = useState<Match | null>(null);
  const byId = (id: string) => players.find((p) => p.id === id)!;
  const solo = players.length < 2;

  const owned = useEntitlements();
  const may = (id: FeatureId) => unlocked(id, owned);

  const start = (picked: Setup) => {
    // Checked again here, not only in the setup's buttons: anything Premium that isn't unlocked
    // (a stale or saved setup) falls back to the free choice.
    let s0 = allowedSetup(picked, may);
    const challenge = s0.mode === 'challenge' ? challengeById(s0.challenge) : null;
    if (s0.mode === 'challenge' && !challenge) s0 = { ...s0, mode: 'classic', challenge: undefined };
    save('number-flip-setup', s0);
    // The square box has nine flaps a side; a challenge brings its own box and level.
    const s1 = squareFor(s0, players.length) ? { ...s0, size: 9 } : challenge ? { ...s0, size: challenge.size, level: challenge.level } : s0;
    // 2 v 2 only where it can be played (a hidden switch never decides a result).
    const s = { ...s1, teams: teamsActive({ ...s1, square: squareFor(s1, players.length) }, players.length) };
    setM({
      fixed: challenge?.rolls ?? null,
      setup: s,
      round: 1,
      order: players.map((p) => p.id),
      turn: 0,
      box: freshBox(s.size),
      scores: [{}],
      lives: Object.fromEntries(players.map((p) => [p.id, LIVES])),
      rows: {},
      phase: 'turn',
    });
  };

  useCrewButton(m ? null : 'crew');
  if (!m) return <SetupScreen setup={setup} onChange={setSetup} solo={solo} count={players.length} onStart={start} may={may} />;
  return <Play m={m} setM={setM} players={players} byId={byId} known={known} onSetup={() => setM(null)} onAgain={() => start(m.setup)} />;
}

/* ---------- Before the game ---------- */

function SetupScreen({ setup, onChange, solo, count, onStart, may }: { setup: Setup; onChange: (s: Setup) => void; solo: boolean; count: number; onStart: (s: Setup) => void; may: (id: FeatureId) => boolean }) {
  const [editing, setEditing] = useState<{ id: string | null; name: string; challenge: Challenge } | null>(null);
  const [looksOpen, setLooksOpen] = useState(false);
  const set = (patch: Partial<Setup>) => {
    sfx.tick();
    buzz(8);
    onChange({ ...setup, ...patch });
  };
  const shown = allowedSetup(setup, may);
  const allowed = shown.mode;
  const mode = solo && allowed === 'survival' ? 'classic' : allowed;
  const teamsPossible = count === 4 && !squareFor(setup, count) && mode !== 'survival';
  const square = squareFor(setup, count);
  const picked: Pick = square ? 'four' : mode;
  // The box takes a moment to build: done while the setup shows, not when the game starts.
  const size = setup.size;
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (!canDraw3D()) woodVars();
      else void loadBox3D().then((mod) => mod.prepareBox3D(square ? 9 : size, square));
    }, 300);
    return () => window.clearTimeout(id);
  }, [size, square]);
  useEffect(() => () => box3d?.dropBox3D(), []);
  return (
    <div className="bd nf-setup">
      <section className="section">
        <h3 className="section-title">{t('Mode')}</h3>
        <div className="nf-modes" role="radiogroup" aria-label={t('Mode')}>
          {PICKS.map((id) => {
            const feature = id === 'four' || id === 'classic' ? null : MODE_FEATURE[id];
            const inner = (
              <>
                <span className="nf-mode-icon" aria-hidden>
                  <Glyph name={MODE_INFO[id].icon} />
                </span>
                <span className="nf-mode-name">{t(MODE_INFO[id].name)}</span>
              </>
            );
            if (feature && !may(feature))
              return (
                <Locked key={id} feature={feature} locked className="nf-mode">
                  {inner}
                </Locked>
              );
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={picked === id}
                className={`nf-mode${picked === id ? ' on' : ''}`}
                disabled={id === 'four' ? count !== 4 : solo && id === 'survival'}
                onClick={() => set(id === 'four' ? { mode: 'classic', square: true } : { mode: id, square: false })}
              >
                {inner}
              </button>
            );
          })}
        </div>
        {/* Every mode's text in the same place, only the picked one seen: as tall as the longest, so
            nothing below moves when the mode changes. */}
        <div className="nf-mode-texts">
          {[...PICKS, 'solo' as const].map((id) => {
            const on = id === 'solo' ? solo && allowed === 'survival' : id === picked && !(solo && allowed === 'survival');
            return (
              <p key={id} className={`nf-mode-text${on ? ' on' : ''}`} aria-hidden={!on}>
                {id === 'solo' ? t('Survival needs 2 or more players.') : t(MODE_INFO[id].text)}
              </p>
            );
          })}
        </div>
      </section>

      {mode === 'challenge' && (
        <section className="section">
          <h3 className="section-title">{t('Your challenges')}</h3>
          <PresetShelf
            feature="number-flip.challenges"
            spec={CHALLENGE_SPEC}
            picked={setup.challenge}
            title={t('Challenges')}
            onPick={(p) => set({ challenge: p.id })}
            onEdit={(p) => setEditing(p ? { id: p.id, name: p.name, challenge: p.data } : { id: null, name: '', challenge: { size: setup.size, level: setup.level, rolls: [] } })}
          />
        </section>
      )}

      {/* The box and the level (a challenge brings its own). Rounds only for a tournament. */}
      {mode !== 'challenge' && (
        <section className={`panel nf-opts${mode === 'tournament' ? '' : ' no-rounds'}`}>
          <div className="nf-opt" role="radiogroup" aria-label={t('Box')}>
            <span className="nf-opt-label">{t('Box')}</span>
            {[9, 12].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={shown.size === n} className={`nf-pill${(square ? 9 : shown.size) === n ? ' on' : ''}`} disabled={square && n !== 9} onClick={() => set({ size: n })}>
                {`1–${n}`}
              </button>
            ))}
            {may('number-flip.advanced') ? (
              <button type="button" role="radio" aria-checked={![9, 12].includes(shown.size)} className={`nf-pill${![9, 12].includes(shown.size) ? ' on' : ''}`} disabled={square} onClick={() => set({ size: [9, 12].includes(setup.size) ? 10 : setup.size })}>
                {t('Custom')}
              </button>
            ) : (
              <Locked feature="number-flip.advanced" locked className="nf-pill" label={t('Custom box')}>
                {t('Custom')}
              </Locked>
            )}
          </div>
          {![9, 12].includes(shown.size) && !square && <Stepper label={t('Flaps')} value={shown.size} min={SIZES.min} max={SIZES.max} name={(n) => `1–${n}`} onChange={(n) => set({ size: n })} />}
          <Choice label={t('Level')} options={['normal', 'hard'] as const} value={setup.level} name={(l) => (l === 'hard' ? t('Hard') : t('Normal'))} onPick={(l) => set({ level: l })} />
          <div className="nf-opt-notes">
            <p className={`nf-opt-note${setup.level === 'normal' ? ' on' : ''}`} aria-hidden={setup.level !== 'normal'}>
              {t('Normal: any open flaps that add up.')}
            </p>
            <p className={`nf-opt-note${setup.level === 'hard' ? ' on' : ''}`} aria-hidden={setup.level !== 'hard'}>
              {t('Hard: only the total, or the two dice themselves.')}
            </p>
          </div>
          {mode === 'tournament' && (
            <>
              <Stepper label={t('Rounds')} value={shown.rounds} min={ROUNDS.min} max={ROUNDS.max} name={String} onChange={(n) => set({ rounds: n })} />
              <Choice
                label={t('Winner')}
                options={['total', 'wins'] as const}
                value={shown.scoring ?? 'total'}
                name={(v) => (v === 'wins' ? t('Most rounds won') : t('Lowest total'))}
                onPick={(v) => set({ scoring: v })}
              />
            </>
          )}
          {mode === 'time' && <Stepper label={t('Time')} value={shown.timeLimit ?? FREE_TIME} min={TIME.min} max={TIME.max} step={15} name={(n) => t('{n} s', { n })} onChange={(n) => set({ timeLimit: n })} />}
          {teamsPossible && (
            <div className="nf-opt" role="group" aria-label={t('2 v 2 teams')}>
              <span className="nf-opt-label">{t('2 v 2 teams')}</span>
              {may('number-flip.teams') ? (
                <button type="button" role="switch" aria-checked={!!shown.teams} className={`nf-pill${shown.teams ? ' on' : ''}`} onClick={() => set({ teams: !shown.teams })}>
                  {shown.teams ? t('On') : t('Off')}
                </button>
              ) : (
                <Locked feature="number-flip.teams" locked className="nf-pill">
                  {t('Off')}
                </Locked>
              )}
            </div>
          )}
          {teamsPossible && shown.teams && <p className="nf-opt-note on">{t('1st and 3rd against 2nd and 4th. Both boxes of a team add up: the lower team total wins.')}</p>}
        </section>
      )}

      <div className="sticky-action">
        <BigButton size="xl" disabled={mode === 'challenge' && !challengeById(setup.challenge)} onClick={() => onStart({ ...setup, mode })}>
          {t('Let’s go')}
        </BigButton>
      </div>
      <button type="button" className="text-btn nf-looks" onClick={() => setLooksOpen(true)}>
        {t('Dice & box')}
      </button>
      <Collection open={looksOpen} onClose={() => setLooksOpen(false)} categories={['dice', 'box']} title={t('Dice & box')} />
      {editing && (
        <ChallengeEditor
          initial={editing}
          onDone={(id) => {
            setEditing(null);
            if (id) set({ challenge: id });
          }}
        />
      )}
    </div>
  );
}

/** A number setting: − and + around its value. */
function Stepper({ label, value, min, max, step = 1, name, onChange }: { label: string; value: number; min: number; max: number; step?: number; name: (n: number) => string; onChange: (n: number) => void }) {
  return (
    <div className="nf-opt nf-stepper" role="group" aria-label={label}>
      <span className="nf-opt-label">{label}</span>
      <button type="button" className="nf-pill" aria-label={t('Less')} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        −
      </button>
      <output className="nf-stepper-value" aria-live="polite">
        {name(value)}
      </output>
      <button type="button" className="nf-pill" aria-label={t('More')} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        +
      </button>
    </div>
  );
}

/** One setting: its name, then its choices as pills. */
function Choice<T extends string | number>({ label, options, value, name, onPick, off }: { label: string; options: readonly T[]; value: T; name: (v: T) => string; onPick: (v: T) => void; off?: (v: T) => boolean }) {
  return (
    <div className="nf-opt" role="radiogroup" aria-label={label}>
      <span className="nf-opt-label">{label}</span>
      {options.map((o) => (
        <button key={String(o)} type="button" role="radio" aria-checked={value === o} className={`nf-pill${value === o ? ' on' : ''}`} disabled={off?.(o)} onClick={() => onPick(o)}>
          {name(o)}
        </button>
      ))}
    </div>
  );
}

/* ---------- The game ---------- */

interface PlayProps {
  m: Match;
  setM: (m: Match | ((m: Match | null) => Match | null)) => void;
  players: Player[];
  byId: (id: string) => Player;
  known: boolean;
  onSetup: () => void;
  /** The same game again: through the start, so a mode no longer unlocked becomes Classic. */
  onAgain: () => void;
}

function Play({ m, setM, players, byId, known, onSetup, onAgain }: PlayProps) {
  const { setup, box } = m;
  const mRef = useRef(m);
  mRef.current = m;
  const who = byId(m.order[m.turn]);
  // Dice in a set order: a challenge's own, or the day's (the same for everyone today).
  const daily = useMemo(() => m.fixed ?? (setup.mode === 'daily' ? dailyRolls(today(), setup.size) : null), [m.fixed, setup.mode, setup.size]);
  const limit = setup.timeLimit ?? TIME_LIMIT;
  const [oneDie, setOneDie] = useState(false);
  /** The flaps falling right now, in the order they go. */
  const [falling, setFalling] = useState<number[]>([]);
  // The box in 3D where the phone can; else the flat one. Already loaded (in the setup): straight in.
  const [three, setThree] = useState(canDraw3D);
  const [Box3DView] = useState(() => box3d?.default ?? Box3DLazy);
  const [now, setNow] = useState(() => Date.now());

  const update = (fn: (x: Match) => Match) => setM((x) => (x ? fn(x) : x));
  const setBox = (b: Partial<Box>) => update((x) => ({ ...x, box: { ...x.box, ...b } }));

  /** The turn is over: its score counts; on to the next player, or the round's end. */
  const endTurn = (x: Match): Match => {
    const id = x.order[x.turn];
    const scores = [...x.scores];
    scores[x.round - 1] = { ...scores[x.round - 1], [id]: score(x.box.open) };
    const last = x.turn === x.order.length - 1;
    return { ...x, scores, rows: { ...x.rows, [id]: x.box.open }, box: { ...x.box, over: true }, phase: last ? 'round' : 'handover' };
  };

  // Time attack: the clock runs from the first roll; at 0 the box closes as it is.
  const timed = setup.mode === 'time' && m.phase === 'turn' && !box.over && box.started != null;
  useEffect(() => {
    if (!timed) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [timed]);
  const left = box.started != null ? Math.max(0, limit - (now - box.started) / 1000) : limit;
  useEffect(() => {
    if (timed && left <= 0 && !box.rolling) stuckEnd(box.open.length);
  });

  /** No move left (or no time): the box shows it a moment (the flaps shiver), then the turn ends. */
  const stuckEnd = (open: number) => {
    sfx.boo();
    buzz([40, 60, 40]);
    update((x) => ({ ...x, box: { ...x.box, rolling: false, over: true } }));
    window.setTimeout(() => update((x) => (x.phase === 'turn' ? endTurn(x) : x)), SHIVER_MS + SHIVER_STAGGER * Math.max(0, open - 1) + 350);
  };

  const roll = () => {
    if (m.phase !== 'turn' || box.rolling || box.over || box.dice) return;
    const one = oneDie && oneDieAllowed(box.open);
    const pair = daily ? daily[box.rolls % daily.length] : [rollDie(), rollDie()];
    const dice = one ? [pair[0]] : pair;
    sfx.tick();
    buzz(15);
    setBox({ dice, rolling: true, picked: [], rolls: box.rolls + 1, started: box.started ?? Date.now() });
    const stuck = !canMove(box.open, dice, setup.level);
    window.setTimeout(() => {
      if (stuck) return stuckEnd(box.open.length);
      sfx.pop();
      buzz(20);
      setBox({ rolling: false });
    }, ROLL_MS);
  };

  const tap = (n: number) => {
    if (m.phase !== 'turn' || box.over || box.rolling || !box.dice || falling.length || !box.open.includes(n)) return;
    const dice = box.dice;
    if (box.picked.includes(n)) {
      sfx.tick();
      setBox({ picked: box.picked.filter((k) => k !== n) });
      return;
    }
    const pick = [...box.picked, n];
    if (!canGrow(box.open, dice, setup.level, pick)) {
      buzz([20, 30, 20]);
      shake(document.querySelector(`.nf-flap[data-n="${n}"]`), 4);
      return;
    }
    sfx.tick();
    buzz(10);
    setBox({ picked: pick });
  };

  /** The picked flaps go down, one after the other; then roll again (or the box is shut). */
  const flipDown = () => {
    if (m.phase !== 'turn' || box.over || box.rolling || !box.dice || falling.length || !isMove(box.open, box.dice, setup.level, box.picked)) return;
    const order = [...box.picked].sort((a, b) => a - b);
    const open = box.open.filter((k) => !order.includes(k));
    setFalling(order);
    setBox({ open, picked: [] });
    // Each one lands with a knock.
    order.forEach((_, i) =>
      window.setTimeout(() => {
        sfx.tick();
        buzz(14);
      }, FALL_MS * 0.55 + STAGGER * i),
    );
    window.setTimeout(() => {
      setFalling([]);
      setOneDie((one) => oneDieAllowed(open) && one);
      if (open.length === 0) {
        celebrate();
        update((x) => endTurn({ ...x, box: { ...x.box, dice: null } }));
      } else setBox({ dice: null });
    }, FALL_MS + STAGGER * (order.length - 1) + 60);
  };

  const nextTurn = () => {
    setOneDie(false);
    update((x) => ({ ...x, turn: x.turn + 1, box: freshBox(setup.size), phase: 'turn' }));
  };

  const scores = m.scores[m.round - 1] ?? {};
  const totals = useMemo(() => {
    const out: Record<string, number> = {};
    for (const r of m.scores) for (const [id, s] of Object.entries(r)) out[id] = (out[id] ?? 0) + s;
    return out;
  }, [m.scores]);

  /* ---------- The round's end ---------- */
  if (m.phase === 'round' || m.phase === 'over') {
    return <RoundEnd {...{ m, setM, byId, scores, onSetup, onAgain }} />;
  }

  const stat = (p: Player) => {
    if (setup.mode === 'survival') return m.lives[p.id] ? <Lives n={m.lives[p.id]} /> : '—';
    if (setup.mode === 'tournament') return t('{n} pts', { n: totals[p.id] ?? 0 });
    return scores[p.id] == null ? '' : scores[p.id] === 0 ? t('Shut') : t('{n} left', { n: scores[p.id] });
  };

  const dice = box.dice;
  // The dice on the felt fade as soon as the flaps go down (Flip down), not once they are down.
  const feltDice = falling.length ? null : dice;
  const total = dice ? sum(dice) : 0;
  const mayOne = oneDieAllowed(box.open) && !dice && !box.over && !falling.length;
  const ready = !!dice && !box.rolling && !falling.length && isMove(box.open, dice, setup.level, box.picked);
  const hint = box.over
    ? box.open.length === 0
      ? t('Box shut. Perfect.')
      : t('No move left: {n} stays open', { n: score(box.open) })
    : box.rolling || known
      ? ''
      : dice
        ? setup.level === 'hard'
          ? dice.length === 2 && dice[0] !== dice[1]
            ? t('Flip {n}, or {a} and {b}', { n: total, a: dice[0], b: dice[1] })
            : t('Flip {n}', { n: total })
          : box.picked.length
            ? total > sum(box.picked)
              ? t('{n} more', { n: total - sum(box.picked) })
              : ''
            : t('Flip flaps that add up to {n}', { n: total })
        : box.rolls === 0
          ? t('Roll, then flip flaps that add up to the dice')
          : t('{n} still open', { n: score(box.open) });

  // What's written on the felt: the clock, the hint or the choice of one die (on both boxes).
  const feltWriting = (withDice: boolean): ReactNode => (
    <>
      {withDice && <FeltDice values={feltDice} rolls={box.rolls} />}
      <div className="nf-hint-row">
        {mayOne ? (
          <div className="nf-one" role="radiogroup" aria-label={t('How many dice')}>
            {[false, true].map((one) => (
              <button key={String(one)} type="button" role="radio" aria-checked={oneDie === one} className={`nf-one-btn${oneDie === one ? ' on' : ''}`} onClick={() => setOneDie(one)}>
                {one ? t('1 die') : t('2 dice')}
              </button>
            ))}
          </div>
        ) : (
          <p className={`nf-hint${stuck ? ' stuck' : ''}`} aria-live="polite">
            {hint}
          </p>
        )}
      </div>
      <span className="sr-only nf-dice-sr" data-dice={dice?.join(',') ?? ''} aria-live="polite">
        {dice && !box.rolling ? dice.join(' + ') : ''}
      </span>
    </>
  );
  const stuck = box.over && box.open.length > 0;
  const flapState = { open: box.open, picked: box.picked, falling, interactive: !!dice && !box.rolling && !box.over && !falling.length && m.phase === 'turn', stuck };
  /** One flap: `open` the ones standing in its row; `live` for the row being played now. */
  const flap = (n: number, open: number[], live: boolean) => {
    const down = !open.includes(n);
    const picked = live && box.picked.includes(n);
    return (
      <button
        key={n}
        type="button"
        data-n={live ? n : undefined}
        className={`nf-flap${down ? ' down' : ''}${picked ? ' picked' : ''}${!live && down ? ' still' : ''}`}
        style={{ '--gx': `${-((n * 67) % 300)}px`, '--d': `${Math.max(0, live ? falling.indexOf(n) : 0) * STAGGER}ms` } as CSSProperties}
        aria-label={down ? t('{n}, flipped', { n }) : String(n)}
        aria-pressed={picked}
        disabled={!live || down || !dice || box.rolling || box.over || falling.length > 0}
        onClick={() => tap(n)}
      >
        {/* A block of wood: its face with the number, its back, its top and its sides. */}
        <span className="nf-block" aria-hidden>
          <span className="nf-side front">
            <span className="nf-flap-face">{n}</span>
          </span>
          <span className="nf-side back" />
          <span className="nf-side top" />
          <span className="nf-side bottom" />
          <span className="nf-side left" />
          <span className="nf-side right" />
        </span>
      </button>
    );
  };
  // The square box: every player's row on a side of their own (two players face each other), the
  // felt in the middle. It turns so the side of whoever's on faces them: always on the same way
  // round, a lap more each round; the felt turns back so its writing stays upright.
  const square = squareFor(setup, players.length);
  const sideOf = (i: number) => (players.length === 2 ? i * 2 : i);
  // Each side its own colour, the same four every time (blue, green, red, yellow), not whatever the
  // players picked, which could be the same blue three times.
  const sideColor = (i: number) => SIDE_COLORS[sideOf(i)];
  const seat = players.findIndex((p) => p.id === m.order[m.turn]);
  const turnAngle = -(90 * sideOf(seat) + 360 * (m.round - 1));
  // The same for the box in 3D: each side's colour and flaps, a lap more each round.
  const squareSides = {
    sides: [0, 1, 2, 3].map((side) => {
      const i = players.findIndex((_, k) => sideOf(k) === side);
      if (i < 0) return null;
      return { color: sideColor(i), open: i === seat ? box.open : (m.rows[players[i].id] ?? flaps(9)) };
    }),
    live: sideOf(seat),
    turn: sideOf(seat) + 4 * (m.round - 1),
  };
  const squareBox = () => (
    <div className="nf-square-stage">
      <div className={`nf-square${stuck ? ' stuck' : ''}`} style={{ ...(woodVars() as CSSProperties), '--turn': `${turnAngle}deg` } as CSSProperties}>
        {players.map((p, i) => {
          const live = i === seat && m.phase === 'turn';
          const open = i === seat ? box.open : (m.rows[p.id] ?? flaps(9));
          return (
            <div key={p.id} className={`nf-side-row${i === seat ? ' on' : ''}`} style={{ '--side': `${sideOf(i) * 90}deg`, '--p': sideColor(i) } as CSSProperties}>
              <span className="nf-side-name">{p.name}</span>
              <div className="nf-flaps">{flaps(9).map((n) => flap(n, open, live))}</div>
            </div>
          );
        })}
        <div className="nf-felt nf-square-felt">{feltWriting(true)}</div>
      </div>
    </div>
  );
  const flatBox = () => (
        <div className={`nf-box ${sizeClass(setup.size)}${stuck ? ' stuck' : ''}`} style={woodVars() as CSSProperties}>
          {rowsOf(setup.size).map((row) => (
            <div key={row[0]} className="nf-flaps" style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}>
              {row.map((n) => flap(n, box.open, true))}
            </div>
          ))}
          <div className="nf-felt">
            {feltWriting(true)}
          </div>
        </div>
  );

  return (
    <div className="bd nf-play">
      <TurnTitle {...{ m, who, setup }} />
      <div className="nf-players" aria-label={t('Players')}>
        {m.order.map((id, i) => {
          const p = byId(id);
          return (
            <div key={id} className={`nf-chip${i === m.turn ? ' on' : ''}${scores[id] != null ? ' done' : ''}`} style={{ '--p': square ? sideColor(players.findIndex((q) => q.id === id)) : p.color } as CSSProperties}>
              <span className="bd-avatar xs" style={{ background: p.color }}>
                <Avatar name={p.name} color={p.color} photo={p.photo} />
              </span>
              <span className="nf-chip-name">{p.name}</span>
              <Bump className="nf-chip-stat" value={setup.mode === 'survival' ? (m.lives[p.id] ?? 0) : String(stat(p))}>{stat(p)}</Bump>
            </div>
          );
        })}
      </div>
      {/* Time attack: the time left, under the names. */}
      {setup.mode === 'time' && (
        <div className="nf-clock" aria-label={t('{n} seconds left', { n: Math.ceil(left) })}>
          <span className="nf-clock-bar" style={{ transform: `scaleX(${left / limit})` }} />
          <span className="nf-clock-n">{Math.ceil(left)}</span>
        </div>
      )}

      {square && !three ? (
        squareBox()
      ) : three ? (
        <Suspense fallback={<div className={`nf-stage ${sizeClass(setup.size)}${square ? ' square' : ''}`}><div className="nf-canvas-host" /></div>}>
          <Box3DView
            size={setup.size}
            flaps={flapState}
            dice={feltDice}
            rolls={box.rolls}
            square={square ? squareSides : undefined}
            onTap={tap}
            onFail={() => setThree(false)}
          >
            {feltWriting(false)}
          </Box3DView>
          {/* The flaps as buttons too, for screen readers (the canvas has none). */}
          <div className="sr-only">
            {flaps(setup.size).map((n) => (
              <button
                key={n}
                type="button"
                className="nf-flap-sr"
                aria-pressed={box.picked.includes(n)}
                disabled={!box.open.includes(n) || !dice || box.rolling || box.over || falling.length > 0}
                onClick={() => tap(n)}
              >
                {box.open.includes(n) ? String(n) : t('{n}, flipped', { n })}
              </button>
            ))}
          </div>
        </Suspense>
      ) : (
        flatBox()
      )}

      <div className="sticky-action nf-actions">
        {m.phase === 'handover' ? (
          <BigButton size="xl" onClick={nextTurn}>
            {t('Pass to {name}', { name: byId(m.order[m.turn + 1]).name })}
          </BigButton>
        ) : (
          <BigButton size="xl" disabled={dice ? !ready : box.rolling || box.over || falling.length > 0} onClick={dice ? flipDown : roll}>
            {box.rolling ? t('Rolling …') : dice ? t('Flip down') : t('Roll')}
          </BigButton>
        )}
      </div>
    </div>
  );
}

function TurnTitle({ m, who, setup }: { m: Match; who: Player; setup: Setup }) {
  const round =
    setup.mode === 'tournament'
      ? t('Round {n} of {of}', { n: m.round, of: setup.rounds })
      : setup.mode === 'daily'
        ? t('Daily challenge · {date}', { date: today() })
        : setup.mode === 'challenge'
          ? t('Challenge')
          : t('Round {n}', { n: m.round });
  return (
    <div className="nf-turn">
      <span className="nf-turn-round">{round}</span>
      <span className="nf-turn-who">{t('{name}’s box', { name: who.name })}</span>
    </div>
  );
}

/* ---------- After a round ---------- */

function RoundEnd({
  m,
  setM,
  byId,
  scores,
  onSetup,
  onAgain,
}: {
  m: Match;
  setM: PlayProps['setM'];
  byId: (id: string) => Player;
  scores: Record<string, number>;
  onSetup: () => void;
  onAgain: () => void;
}) {
  const { setup } = m;
  const solo = m.order.length < 2;
  const { best, worst } = ranking(scores);
  const shut = Object.keys(scores).filter((id) => scores[id] === 0);

  // Survival: lives go once, when the round ends.
  const lives = setup.mode === 'survival' ? loseLives(m.lives, scores) : m.lives;
  const alive = m.order.filter((id) => lives[id] > 0);
  const fixedDice = setup.mode === 'daily' || setup.mode === 'challenge';
  const last = setup.mode === 'tournament' ? m.round >= setup.rounds : setup.mode === 'survival' ? alive.length <= 1 : fixedDice;
  // 2 v 2: the 1st and 3rd against the 2nd and 4th (not in survival).
  const teams = setup.teams ? teamsOf(m.order) : null;
  const table = setup.mode === 'tournament' ? standings(m.scores, setup.scoring ?? 'total', teams) : null;
  const teamRound = teams ? teamTotals(scores, teams) : null;
  // The winner: the tournament's first, the lower team, the most lives, or the lowest box.
  const final = !last
    ? null
    : table
      ? ranking(Object.fromEntries(table.map((r) => [r.id, setup.scoring === 'wins' ? r.total - r.wins * 1_000_000 : r.total])))
      : teamRound
        ? ranking({ 'team-1': teamRound[0], 'team-2': teamRound[1] })
        : ranking(setup.mode === 'survival' ? Object.fromEntries(m.order.map((id) => [id, -lives[id]])) : scores);

  // The best on this phone: today's for the daily dice, all-time for a challenge.
  const bestKey =
    setup.mode === 'challenge' && setup.challenge && m.fixed ? challengeKey(setup.challenge, { size: setup.size, level: setup.level, rolls: m.fixed }) : `number-flip-daily-${setup.size}-${setup.level}`;
  const [dayBest] = useState(() => {
    if (!fixedDice) return null;
    const saved = load<{ date: string; best: number } | null>(bestKey, null);
    const mine = Math.min(...Object.values(scores));
    const before = saved && (setup.mode === 'challenge' || saved.date === today()) ? saved.best : null;
    const now = before == null ? mine : Math.min(before, mine);
    save(bestKey, { date: today(), best: now });
    return { before, now };
  });

  const celebrated = useRef(false);
  useEffect(() => {
    if (!celebrated.current && last && !shut.length) {
      celebrated.current = true;
      celebrate();
    }
  }, [last, shut.length]);

  const names = (ids: string[]) => ids.map((id) => byId(id).name).join(', ');
  let drinks = '';
  if (setup.mode === 'survival') drinks = worst.length ? t('{names}: lose a life', { names: names(worst) }) : t('All level: nobody loses a life');
  else if (teamRound) drinks = teamRound[0] === teamRound[1] ? t('Both teams level') : t('{names} win the round', { names: names(teams![teamRound[0] < teamRound[1] ? 0 : 1]) });
  else if (setup.mode === 'tournament') drinks = last && final?.worst.length ? t('{names}: last place', { names: names(final.worst) }) : '';
  else if (!solo) drinks = shut.length ? t('{names} shut the box and win the round', { names: names(shut) }) : worst.length ? t('{names}: highest score this round', { names: names(worst) }) : t('All level');

  const next = () =>
    setM((x) =>
      x
        ? {
            ...x,
            round: x.round + 1,
            order: setup.mode === 'survival' ? x.order.filter((id) => lives[id] > 0) : x.order,
            lives,
            turn: 0,
            box: freshBox(setup.size),
            scores: [...x.scores, {}],
            rows: {},
            phase: 'turn',
          }
        : x,
    );
  const again = onAgain;

  const order = table && !teams ? table.map((r) => r.id) : [...m.order].sort((a, b) => scores[a] - scores[b]);
  const rows = order.filter((id) => m.order.includes(id));
  const winnerName = (id: string) => (id.startsWith('team-') && teams ? names(teams[Number(id.slice(5)) - 1]) : byId(id).name);
  const title = last
    ? final && final.best.length === 1
      ? solo
        ? t('{n} left open', { n: scores[final.best[0]] })
        : t('{name} wins', { name: winnerName(final.best[0]) })
      : t('A tie')
    : t('Round {n}', { n: m.round });
  const tableValue = (id: string) => {
    const r = table?.find((x) => x.id === id);
    return r ? (setup.scoring === 'wins' ? t('{n} won', { n: r.wins }) : t('{n} pts', { n: r.total })) : '';
  };

  return (
    <div className="bd nf-end">
      <Finished game="number-flip" players={m.order.map(byId)} end />
      <div className="bd-head center">
        <span className="nf-end-kicker">{setup.mode === 'daily' ? t('Daily challenge · {date}', { date: today() }) : t(MODE_INFO[setup.mode].name)}</span>
        <h2 className="bd-title big">{title}</h2>
        {!last && best.length > 0 && !solo && <p className="lead">{t('Lowest this round: {names}', { names: names(best) })}</p>}
      </div>
      <section className="panel nf-table">
        {rows.map((id) => {
          const p = byId(id);
          return (
            <div key={id} className={`nf-row${best.includes(id) ? ' best' : ''}`}>
              <span className="bd-avatar xs" style={{ background: p.color }}>
                <Avatar name={p.name} color={p.color} photo={p.photo} />
              </span>
              <span className="nf-row-name">{p.name}</span>
              {setup.mode === 'survival' && <span className="nf-row-lives">{lives[id] ? <Lives n={lives[id]} /> : t('Out')}</span>}
              <span className="nf-row-score">{scores[id] === 0 ? t('Shut') : scores[id]}</span>
              {table && !teams && <span className="nf-row-total">{tableValue(id)}</span>}
            </div>
          );
        })}
      </section>
      {teams && (
        <section className="panel nf-table nf-teams" aria-label={t('Teams')}>
          {teams.map((team, i) => (
            <div key={i} className={`nf-row${final?.best.includes(`team-${i + 1}`) || (!last && teamRound && teamRound[i] <= teamRound[1 - i]) ? ' best' : ''}`}>
              <span className="nf-row-name">{names(team)}</span>
              <span className="nf-row-score">{teamRound?.[i]}</span>
              {table && <span className="nf-row-total">{tableValue(`team-${i + 1}`)}</span>}
            </div>
          ))}
        </section>
      )}
      {drinks && <p className="nf-drinks">{drinks}</p>}
      {dayBest && (
        <p className="nf-mode-text">
          {setup.mode === 'challenge'
            ? dayBest.before == null || dayBest.now < dayBest.before
              ? t('Your best on this challenge: {n}', { n: dayBest.now })
              : t('Your best on this challenge is still {n}', { n: dayBest.now })
            : dayBest.before == null || dayBest.now < dayBest.before
              ? t('Your best today: {n}', { n: dayBest.now })
              : t('Your best today is still {n}', { n: dayBest.now })}
        </p>
      )}
      <div className="sticky-action nf-end-actions">
        {last ? (
          <>
            <BigButton size="xl" onClick={again}>
              {t('Play again')}
            </BigButton>
            <button type="button" className="text-btn" onClick={onSetup}>
              {t('Change the mode')}
            </button>
          </>
        ) : (
          <>
            <BigButton size="xl" onClick={next}>
              {setup.mode === 'tournament' ? t('Round {n} of {of}', { n: m.round + 1, of: setup.rounds }) : t('Next round')}
            </BigButton>
            <button type="button" className="text-btn" onClick={onSetup}>
              {t('Change the mode')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** Lives left, as hearts. */
function Lives({ n }: { n: number }) {
  return (
    <span className="nf-hearts" aria-label={String(n)}>
      {Array.from({ length: n }, (_, i) => (
        <Glyph key={i} name="heart" fill="currentColor" />
      ))}
    </span>
  );
}
