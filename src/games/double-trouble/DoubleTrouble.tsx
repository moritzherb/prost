import { useEffect, useRef, useState } from 'react';
import Alert from '../../components/Alert';
import { OnTurn } from '../../components/BankDice';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import NextName from '../../components/NextName';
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
import { cellIndex, CELLS, cleanGame, done, filled, MAX_RULE, newGame, rolled, SIZE, write, type Game } from './logic';
import './DoubleTrouble.css';

const SIDE = Array.from({ length: SIZE }, (_, i) => i + 1);

export default function DoubleTrouble({ players, exit }: GameProps) {
  const known = useApp().knows('double-trouble');
  const [starterId, setStarterId] = useState(() => pick(players).id);
  // Kept like Quiz Board's board; lib/storage.ts forgets it when the game is left or the app opens again.
  const [g, setG] = usePersistentState<Game | null>('double-trouble:game', null, (raw) => cleanGame(raw, players.length));
  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState(false);
  const [thrown, setThrown] = useState<number[] | null>(null);
  const [throws, setThrows] = useState(0);
  const [lastDie, setLastDie] = useState<number[] | null>(null);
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
            setDraft('');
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
      },
      reducedMotion() ? 150 : THROW_MS,
    );
  };
  const next = players[(g.current + 1) % players.length];
  const where = g.row != null && g.col != null ? t('Row {r}, column {c}', { r: g.row, c: g.col }) : '';
  const sub = g.phase === 'row' ? t('Roll for the row') : g.phase === 'col' ? t('Row {r}: roll for the column', { r: g.row ?? '' }) : where;

  return (
    <div className="bd dt">
      <OnTurn player={up} sub={sub} />
      <Board g={g} />
      <p className="dt-count center">{t('Rules on the board: {n} of {total}', { n: filled(g), total: CELLS })}</p>

      {(g.phase === 'row' || g.phase === 'col') && (
        <>
          <div className="dt-felt">
            <FeltDice values={thrown ?? lastDie} rolls={throws} count={1} />
          </div>
          <div className="sticky-action">
            <BigButton size="xl" disabled={rolling} onClick={roll}>
              {g.phase === 'row' ? t('Roll the row') : t('Roll the column')}
            </BigButton>
          </div>
        </>
      )}

      {g.phase === 'write' && (
        <>
          <section className="panel dt-card">
            <span className="kicker">{t('Empty square: write a rule for it')}</span>
            <textarea
              className="friends-input preset-input dt-input"
              value={draft}
              maxLength={MAX_RULE}
              rows={3}
              placeholder={t('e.g. Everyone with glasses drinks')}
              aria-label={t('Your rule')}
              onChange={(e) => setDraft(e.target.value)}
            />
          </section>
          <div className="sticky-action">
            <BigButton
              size="xl"
              disabled={!draft.trim()}
              onClick={() => {
                setG(write(g, players.length, draft));
                setDraft('');
                setLastDie(null);
              }}
            >
              {t('Save the rule')}
            </BigButton>
          </div>
        </>
      )}

      {g.phase === 'do' && g.row != null && g.col != null && (
        <>
          <section className="panel dt-card" aria-live="polite">
            <span className="kicker">{t('Do what it says')}</span>
            <p className="dt-rule">{g.cells[cellIndex(g.row, g.col)]}</p>
          </section>
          <div className="sticky-action">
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
          </div>
        </>
      )}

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
            setDraft('');
            setLastDie(null);
            setG(null);
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/** The 6 × 6 board: squares with a rule are filled in; the row and square just rolled stand out. */
function Board({ g }: { g: Game }) {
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
            const rule = g.cells[cellIndex(r, c)];
            const here = g.row === r && g.col === c;
            const lane = g.row === r && g.col == null;
            return (
              <span
                key={c}
                role="gridcell"
                className={`dt-cell${rule ? ' full' : ''}${here ? ' here' : ''}${lane ? ' lane' : ''}`}
                aria-label={rule ? t('Row {r}, column {c}: {rule}', { r, c, rule }) : t('Row {r}, column {c}: empty', { r, c })}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
