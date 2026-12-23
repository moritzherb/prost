import { useEffect, useRef, useState } from 'react';
import Alert from '../../components/Alert';
import Bubble from '../../components/Bubble';
import { OnTurn } from '../../components/BankDice';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import NextName from '../../components/NextName';
import RuleNote from '../../components/RuleNote';
import WhoStarts from '../../components/WhoStarts';
import { t } from '../../i18n';
import { reducedMotion } from '../../lib/cardFly';
import { celebrate, sfx } from '../../lib/fx';
import { throwDice } from '../../lib/pushLuck';
import { pick } from '../../lib/random';
import { usePersistentState } from '../../lib/storage';
import { useCrewButton, usePlaying, useResetButton } from '../../lib/turn';
import { useApp } from '../../state/AppState';
import FeltDice, { THROW_MS } from '../number-flip/FeltDice';
import type { GameProps } from '../types';
import { cellIndex, CELLS, cleanGame, done, filled, MAX_RULE, newGame, rolled, SIZE, tint, write, type Game } from './logic';
import './DoubleTrouble.css';

/** How long row and column both stay lit before the square says what to do. */
const CROSS_MS = 1500;
const SIDE = Array.from({ length: SIZE }, (_, i) => i + 1);

export default function DoubleTrouble({ players, exit }: GameProps) {
  const known = useApp().knows('double-trouble');
  const [starterId, setStarterId] = useState(() => pick(players).id);
  // Kept like Quiz Board's board; lib/storage.ts forgets it when the game is left or the app opens again.
  const [g, setG] = usePersistentState<Game | null>('double-trouble:game', null, (raw) => cleanGame(raw, players.length));
  const [asking, setAsking] = useState(false);
  /** The square tapped to read it. */
  const [peek, setPeek] = useState<number | null>(null);
  const [thrown, setThrown] = useState<number[] | null>(null);
  const [throws, setThrows] = useState(0);
  const [lastDie, setLastDie] = useState<number[] | null>(null);
  /** The column was just rolled: only the board shows it so far. */
  const [crossing, setCrossing] = useState(false);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  usePlaying(!!g);
  useCrewButton(g ? null : 'crew');
  useResetButton(g && g.phase !== 'over' && filled(g) > 0 ? () => setAsking(true) : null);
  const over = g?.phase === 'over';
  useEffect(() => {
    if (over) celebrate();
  }, [over]);

  if (!g) {
    return (
      <div className="bd">
        <WhoStarts players={players} starterId={starterId} onPick={setStarterId} lead={!known && t('Then the die goes round to the left. The game ends when all 36 squares have a rule.')} />
        <div className="sticky-action">
          <BigButton size="xl" onClick={() => setG(newGame(players.length, Math.max(0, players.findIndex((p) => p.id === starterId))))}>
            {t('Let’s go')}
          </BigButton>
        </div>
      </div>
    );
  }

  if (over) {
    return (
      <div className="bd">
        <div className="bd-head center">
          <span className="kicker">{t('Double Trouble')}</span>
          <h2 className="bd-title big">{t('All 36 squares have a rule')}</h2>
        </div>
        <Board g={g} />
        <Finished game="double-trouble" end />
        <EndActions
          again={() => {
            setLastDie(null);
            setG(null);
          }}
          exit={exit}
        />
      </div>
    );
  }

  const up = players[g.current] ?? players[0];
  const rolling = thrown != null;
  const doing = g.phase === 'do' && !crossing;
  const roll = () => {
    if (rolling || (g.phase !== 'row' && g.phase !== 'col')) return;
    const v = throwDice(1);
    setThrown(v);
    setThrows((n) => n + 1);
    sfx.tick();
    timer.current = window.setTimeout(
      () => {
        setThrown(null);
        setLastDie(v);
        setG(rolled(g, v[0]));
        if (g.phase !== 'col') return;
        setCrossing(true);
        timer.current = window.setTimeout(() => setCrossing(false), CROSS_MS);
      },
      reducedMotion() ? 150 : THROW_MS,
    );
  };
  const next = players[(g.current + 1) % players.length];
  const where = g.row != null && g.col != null ? t('Row {r}, column {c}', { r: g.row, c: g.col }) : '';
  const sub = g.phase === 'row' ? t('Roll for the row') : g.phase === 'col' ? t('Row {r}: roll for the column', { r: g.row ?? '' }) : where;

  return (
    <div className="bd dt" onClick={() => setPeek(null)}>
      <OnTurn player={up} sub={sub} />
      <Board g={g} lit={crossing || g.col == null} peek={peek} onPeek={(i) => setPeek(i === peek ? null : i)} />
      <p className="dt-count center">{t('Rules on the board: {n} of {total}', { n: filled(g), total: CELLS })}</p>

      {/* Before the button row: that keeps its place only as the last thing on the screen. */}
      {g.phase === 'write' && !crossing && (
        <RuleNote
          title={t('An empty square: write its rule')}
          sub={where}
          max={MAX_RULE}
          color={up.color}
          onSave={(rule) => {
            setG(write(g, players.length, rule));
            setLastDie(null);
          }}
        />
      )}
      {/* One room for the die and for what a square says: the board never moves. */}
      <div className="dt-room">
        {doing && g.row != null && g.col != null ? (
          <section className="dt-do" aria-live="polite">
            <span className="kicker">{t('Do what it says')}</span>
            <p className="dt-rule">{g.cells[cellIndex(g.row, g.col)]}</p>
          </section>
        ) : (
          <FeltDice values={thrown ?? lastDie} rolls={throws} count={1} />
        )}
      </div>
      {/* Keyed: without it Roll became Next, still green while it changed over. */}
      <div key={doing ? 'next' : 'roll'} className="sticky-action">
        {doing ? (
          <BigButton
            size="xl"
            variant="light"
            onClick={() => {
              setG(done(g, players.length));
              setLastDie(null);
            }}
          >
            <NextName text={t('Next: {name} →')} name={next.name} />
          </BigButton>
        ) : (
          <BigButton size="xl" disabled={rolling || g.phase === 'write' || crossing} onClick={roll}>
            {g.phase === 'row' ? t('Roll the row') : t('Roll the column')}
          </BigButton>
        )}
      </div>

      {asking && (
        <Alert
          title={t('Start over?')}
          text={t('Every rule on the board is wiped.')}
          action={t('Start over')}
          onConfirm={() => {
            setAsking(false);
            // A die still rolling belongs to the old board.
            window.clearTimeout(timer.current);
            setThrown(null);
            setCrossing(false);
            setLastDie(null);
            setG(null);
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/** The 6 × 6 board: squares with a rule each have a colour; the row, column and square just rolled stand out.
 *  Tapped, a square says in a bubble what is on it. */
function Board({ g, lit = false, peek = null, onPeek }: { g: Game; lit?: boolean; peek?: number | null; onPeek?: (i: number) => void }) {
  return (
    <div className="dt-board" role="grid" aria-label={t('Board')}>
      <span className="dt-corner" aria-hidden="true" />
      {SIDE.map((c) => (
        <span key={`c${c}`} className={`dt-head${g.col === c ? ' on' : ''}`} aria-hidden="true">
          {c}
        </span>
      ))}
      {SIDE.map((r) => (
        <div key={r} className="dt-row" role="row">
          <span className={`dt-head${g.row === r ? ' on' : ''}`} aria-hidden="true">
            {r}
          </span>
          {SIDE.map((c) => {
            const i = cellIndex(r, c);
            const rule = g.cells[i];
            const here = g.row === r && g.col === c;
            const lane = lit && (g.row === r || g.col === c);
            return (
              <button
                key={c}
                type="button"
                role="gridcell"
                className={`dt-cell${rule ? ' full' : ''}${here ? ' here' : ''}${lane ? ' lane' : ''}`}
                style={rule ? { background: tint(i, rule) } : undefined}
                aria-label={rule ? t('Row {r}, column {c}: {rule}', { r, c, rule }) : t('Row {r}, column {c}: empty', { r, c })}
                onClick={(e) => {
                  // The tap on the screen round it puts the bubble away.
                  e.stopPropagation();
                  onPeek?.(i);
                }}
              />
            );
          })}
        </div>
      ))}
      {peek != null && (
        <div className="dt-peek">
          <Bubble key={peek} x={((peek % SIZE) + 0.5) / SIZE} y={Math.floor(peek / SIZE) / SIZE}>
            {g.cells[peek] ?? t('This square is empty')}
          </Bubble>
        </div>
      )}
    </div>
  );
}
