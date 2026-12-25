import { useEffect, useRef, useState } from 'react';
import { useHeld } from '../../lib/hold';
import Alert from '../../components/Alert';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import { t, tx } from '../../i18n';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { nightRunning } from '../../lib/storage';
import { useApp, type Player } from '../../state/AppState';
import type { GameProps } from '../types';
import { canPlay, fromPosition, newGame, play, playable, randomMove, type Game, type Mark } from './logic';
import { allowedTtt, cleanPosition, cleanTtt, isClassic, matchGames, type Position, type TttRules } from './premium';
import RulesSheet from './RulesSheet';
import { useMay, useStored } from '../../premium/RulesBits';

interface TttSetup {
  rules: TttRules;
  position: { id: string; p: Position } | null;
}
const cleanSetup = (raw: unknown): TttSetup => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<{ rules: unknown; position: { id?: unknown; p?: unknown } | null }>;
  const p = cleanPosition(r.position?.p);
  // The mode (blitz, best of, …) is picked per match and never kept for the next one.
  return { rules: cleanTtt(null), position: p && typeof r.position?.id === 'string' ? { id: r.position.id, p } : null };
};
import { useBarButton, useCrewButton, useResetButton } from '../../lib/turn';

/** Where each small board lies, said the way players say it. */
const PLACES = ['top left', 'top', 'top right', 'left', 'middle', 'right', 'bottom left', 'bottom', 'bottom right'] as const;
const PLACE_NAME: Record<(typeof PLACES)[number], string> = {
  'top left': tx('the top left board'),
  top: tx('the top board'),
  'top right': tx('the top right board'),
  left: tx('the left board'),
  middle: tx('the middle board'),
  right: tx('the right board'),
  'bottom left': tx('the bottom left board'),
  bottom: tx('the bottom board'),
  'bottom right': tx('the bottom right board'),
};

export default function MegaTicTacToe({ players, exit }: GameProps) {
  // Who plays, and who is X (X starts): picked before every match, with two players too.
  const [pair, setPair] = useState<[Player, Player] | null>(null);
  useCrewButton(pair ? null : 'crew');
  if (!pair) return <PickTwo players={players} onPick={setPair} />;
  return <Match pair={pair} onSwap={() => setPair([pair[1], pair[0]])} exit={exit} />;
}

function PickTwo({ players, onPick }: { players: Player[]; onPick: (p: [Player, Player]) => void }) {
  const [chosen, setPicked] = useState<Player[]>(() => players.slice(0, 2));
  // The crew can change while this shows: only who is still in it, as they are now.
  const picked = chosen.flatMap((c) => players.filter((p) => p.id === c.id));
  const toggle = (p: Player) => {
    sfx.tick();
    buzz(8);
    setPicked(picked.some((q) => q.id === p.id) ? picked.filter((q) => q.id !== p.id) : [...picked, p].slice(-2));
  };
  return (
    <div className="bd mt-pick">
      <div className="bd-head">
        <h2 className="bd-title">{t('Who plays?')}</h2>
        <p className="lead">{players.length === 2 ? t('X starts.') : t('Pick two. The first one is X and starts.')}</p>
      </div>
      <div className="mt-pick-list">
        {players.map((p) => {
          const at = picked.findIndex((q) => q.id === p.id);
          return (
            <button key={p.id} type="button" className={`mt-pick-row${at >= 0 ? ' on' : ''}`} aria-pressed={at >= 0} onClick={() => toggle(p)}>
              <span className="bd-avatar xs" style={{ background: p.color }}>
                <Avatar name={p.name} color={p.color} photo={p.photo} />
              </span>
              <span className="mt-pick-name">{p.name}</span>
              <span className={`mt-pick-mark${at === 0 ? ' x' : at === 1 ? ' o' : ''}`} aria-hidden>
                {at === 0 ? <MarkIcon mark="X" /> : at === 1 ? <MarkIcon mark="O" /> : null}
              </span>
            </button>
          );
        })}
      </div>
      {picked.length === 2 && (
        <button
          type="button"
          className="text-btn box-btn mt-pick-swap"
          onClick={() => {
            sfx.tick();
            buzz(8);
            setPicked([picked[1], picked[0]]);
          }}
        >
          {t('Swap X and O')}
        </button>
      )}
      <div className="sticky-action">
        <BigButton size="xl" disabled={picked.length < 2} onClick={() => onPick([picked[0], picked[1]])}>
          {picked.length < 2 ? t('Pick two players') : t('Let’s go')}
        </BigButton>
      </div>
    </div>
  );
}

function Match({ pair, onSwap, exit }: { pair: [Player, Player]; onSwap: () => void; exit: () => void }) {
  const may = useMay();
  const [setup, setSetup] = useStored<TttSetup>('mega-ttt:setup', cleanSetup);
  const [sheet, setSheet] = useState(false);
  // The settings when the sheet opened: Cancel puts them back.
  const [before, setBefore] = useState(setup);
  /** A new game: Premium checked now (rules, and a start position of your own). */
  const fresh = (s: TttSetup = setup): Game => {
    const rules = allowedTtt(s.rules, may);
    const r = isClassic(rules) ? undefined : rules;
    const pos = s.position && may('mega-ttt.challenges') ? s.position.p : null;
    return pos ? fromPosition(pos.cells, pos.turn, r) : { ...newGame(), ...(r ? { rules: r } : {}) };
  };
  const [g, setG] = useState<Game>(() => fresh());
  // Best of: wins by player id (fixed with the match's first game).
  const [score, setScore] = useState<{ wins: Record<string, number>; played: number; match: TttRules['match'] }>(() => ({ wins: {}, played: 0, match: g.rules?.match ?? 'single' }));
  const counted = useRef<Game | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  // "We know the games": no telling where to play, only what happened.
  const known = useApp().knows('mega-ttt');
  const who = (m: Mark) => (m === 'X' ? pair[0] : pair[1]);
  const open = playable(g);

  useEffect(() => {
    if (g.winner && g.winner !== 'draw') celebrate();
    if (!g.winner || counted.current === g) return;
    counted.current = g;
    setScore((sc) => ({ ...sc, played: sc.played + 1, wins: g.winner === 'draw' ? sc.wins : { ...sc.wins, [who(g.winner as Mark).id]: (sc.wins[who(g.winner as Mark).id] ?? 0) + 1 } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.winner]);
  const games = matchGames(score.match);
  const need = Math.ceil(games / 2);
  const matchOver = score.match === 'single' || score.played >= games || Object.values(score.wins).some((n) => n >= need);
  // Blitz: seconds left for this move; time up, a legal move is made for the player. The clock waits
  // for the first move, and a tap on it stops it and starts it again.
  const [left, setLeft] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const blitz = g.rules?.blitz ?? 0;
  const first = setup.position && may('mega-ttt.challenges') ? fromPosition(setup.position.p.cells, setup.position.p.turn).moves : 0;
  // Shot-o-Clock over the game holds the clock too (lib/hold.ts).
  const held = useHeld();
  const running = !!blitz && !g.winner && !sheet && !asking && !paused && !held && g.moves > first;
  useEffect(() => {
    setLeft(!blitz || g.winner ? null : blitz);
    // A new move (or game) starts the clock again.
  }, [g.moves, g.winner, blitz, score.played]);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setLeft((n) => (n == null ? n : n - 1)), 1000);
    return () => window.clearInterval(id);
  }, [running, g.moves, score.played]);
  useEffect(() => {
    if (left !== 0 || g.winner) return;
    const m = randomMove(g);
    if (m) tap(m.board, m.cell);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);

  const tap = (board: number, cell: number) => {
    if (!canPlay(g, board, cell)) {
      if (!g.winner && g.cells[board][cell] == null) buzz([15, 30, 15]);
      return;
    }
    const mark = g.turn;
    const next = play(g, board, cell);
    sfx.tick();
    buzz(12);
    if (next.boards[board] === mark && g.boards[board] == null) {
      sfx.pop();
      buzz([20, 40, 30]);
      setNote(t('{name} takes {place}', { name: who(mark).name, place: t(PLACE_NAME[PLACES[board]]) }));
    } else if (next.boards[board] === 'draw' && g.boards[board] == null) setNote(t('Nobody gets {place}: it’s full', { place: t(PLACE_NAME[PLACES[board]]) }));
    else setNote(null);
    setG(next);
  };

  // Start over, in the bar (only once a mark is down; a game that is won has its own Play again).
  useResetButton(g.winner ? null : () => g.moves > 0 && setAsking(true));
  // Board and rules sit in the bar next to the X, until the first move is made.
  useBarButton('options', !g.winner && g.moves <= first ? { label: t('Board & rules'), icon: 'options', run: () => (setBefore(setup), setSheet(true)) } : null);

  const restart = (swap: boolean, newMatch = true) => {
    setNote(null);
    setPaused(false);
    const next = fresh();
    setG(next);
    if (newMatch) setScore({ wins: {}, played: 0, match: next.rules?.match ?? 'single' });
    if (swap) onSwap();
  };
  const scoreText =
    score.match !== 'single'
      ? `${t('Best of {n}', { n: games })} · ${pair.map((p) => `${p.name} ${score.wins[p.id] ?? 0}`).join(' – ')}`
      : null;

  /** Who has won: the game or, once it is over, the match. */
  const [x, o] = pair.map((p) => score.wins[p.id] ?? 0);
  const champion = g.winner && matchOver && score.match !== 'single' ? (x === o ? 'draw' : x > o ? 'X' : 'O') : g.winner;
  // Who won shows at the top, on the winner (a match's, once that is over), and a draw on both; the words
  // under the board are only read out then: that room is the buttons'.
  const info = g.winner
    ? matchOver && score.match !== 'single'
      ? champion === 'draw'
        ? t('The match is a draw')
        : t('{name} wins the match', { name: who(champion!).name })
      : g.winner === 'draw'
        ? t('A draw: every board is decided, no three in a row')
        : ''
    : (note ??
      (known
        ? ''
        : g.next != null
        ? t('{name}: play in {place}', { name: who(g.turn).name, place: t(PLACE_NAME[PLACES[g.next]]) })
        : g.moves === 0
          ? t('{name} starts: anywhere', { name: who(g.turn).name })
          : t('{name}: free choice, any open board', { name: who(g.turn).name })));

  return (
    <div className={`bd mt-play turn-${g.turn === 'X' ? 'x' : 'o'}${g.winner ? ' over' : ''}${known ? ' known' : ''}`}>
      {g.winner && <Finished game="mega-ttt" players={pair} end />}
      <div className="mt-players">
        {(['X', 'O'] as Mark[]).map((m) => {
          const p = who(m);
          const on = !g.winner && g.turn === m;
          const won = champion === m;
          return (
            <div key={m} className={`mt-player ${m === 'X' ? 'x' : 'o'}${on ? ' on' : ''}${won ? ' won' : ''}`} aria-current={on ? 'true' : undefined}>
              <span className="mt-player-face">
                <span className="bd-avatar sm" style={{ background: p.color }}>
                  <Avatar name={p.name} color={p.color} photo={p.photo} />
                </span>
                <span className="mt-player-mark">
                  <MarkIcon mark={m} />
                </span>
              </span>
              <span className="mt-player-text">
                <span className="mt-player-name">{p.name}</span>
                <span className="mt-player-sub">{champion === 'draw' ? t('A draw') : won ? t('Winner') : on ? t('Your turn') : boardsText(g.boards.filter((o) => o === m).length)}</span>
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-big" role="grid" aria-label={t('Board')}>
        {g.cells.map((cells, b) => {
          const owner = g.boards[b];
          const live = open.includes(b);
          const inLine = g.line?.includes(b);
          return (
            <div
              key={b}
              role="row"
              className={`mt-small${live ? ' live' : ''}${owner ? ` owned ${owner === 'draw' ? 'draw' : owner === 'X' ? 'x' : 'o'}` : ''}${inLine ? ' line' : ''}`}
              aria-label={t(PLACE_NAME[PLACES[b]])}
            >
              {cells.map((c, i) => {
                const last = g.last?.board === b && g.last.cell === i;
                const inSmallLine = g.lines[b]?.includes(i);
                return (
                  <button
                    key={i}
                    type="button"
                    role="gridcell"
                    className={`mt-cell${c ? ` ${c === 'X' ? 'x' : 'o'}` : ''}${last ? ' last' : ''}${inSmallLine ? ' in-line' : ''}`}
                    aria-label={c ?? t('Empty')}
                    disabled={!live || c != null}
                    onClick={() => tap(b, i)}
                  >
                    {c && <MarkIcon mark={c} />}
                  </button>
                );
              })}
              {owner && owner !== 'draw' && (
                <span className="mt-small-owner" aria-hidden>
                  <MarkIcon mark={owner} />
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className={`mt-foot${scoreText ? ' match' : ''}${blitz ? ' blitz' : ''}`}>
        <p key={info} className={`mt-info${g.winner ? ' sr-only' : note ? ' note' : ''}`} aria-live="polite">
          {info}
        </p>
        {scoreText && <p className="mt-score">{scoreText}</p>}
        {g.winner && (
          // Two buttons, no more fit: in a Game Night the second one leads back to that.
          <EndActions again={() => restart(g.winner === 'X', matchOver)} againLabel={matchOver ? undefined : t('Next game')} exit={nightRunning() ? undefined : exit} />
        )}
        {/* The clock's place: kept while there is no clock, so the board never moves. */}
        {!g.winner && (
          <div className={`mt-slot${blitz ? ' blitz' : ''}`}>
            {left != null && g.rules?.blitz ? (
              <button type="button" className={`mt-clock${left <= 3 ? ' low' : ''}${paused ? ' paused' : ''}${g.moves > first ? '' : ' idle'}`} onClick={() => g.moves > first && setPaused((p) => !p)} aria-pressed={paused} role="timer" aria-label={t('{n} s left', { n: Math.max(0, left) })}>
                <svg viewBox="0 0 44 44" aria-hidden="true">
                  <circle className="mt-clock-track" cx="22" cy="22" r="19" />
                  <circle key={`${g.moves}-${score.played}`} className="mt-clock-ring" cx="22" cy="22" r="19" pathLength="100" style={{ animationDuration: `${g.rules.blitz}s`, animationPlayState: running ? 'running' : 'paused' }} />
                </svg>
                <span className="mt-clock-n">{paused ? <span className="mt-pause" aria-hidden="true" /> : Math.max(0, left)}</span>
              </button>
            ) : null}
          </div>
        )}
      </div>
      <RulesSheet
        open={sheet}
        onClose={() => {
          setSheet(false);
          // The settings apply from the game that starts now.
          restart(false);
        }}
        onCancel={() => (setSetup(before), setSheet(false))}
        rules={setup.rules}
        onRules={(rules) => setSetup({ ...setup, rules })}
        position={setup.position}
        onPosition={(position) => setSetup({ ...setup, position })}
      />
      {asking && (
        <Alert
          title={t('Start over?')}
          text={t('The board is cleared and X starts again.')}
          action={t('Start over')}
          onConfirm={() => {
            setAsking(false);
            restart(false);
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
}

const boardsText = (n: number) => (n === 1 ? t('1 board') : t('{n} boards', { n }));

/** X: two strokes; O: a ring. Drawn as they appear. The Minimal board design: a square and a dot. */
function MarkIcon({ mark }: { mark: Mark }) {
  if (typeof document !== 'undefined' && document.documentElement.dataset.ttt === 'minimal')
    return (
      <svg className={`mt-mark ${mark === 'X' ? 'x' : 'o'}`} viewBox="0 0 24 24" aria-hidden>
        {mark === 'X' ? <rect x="6" y="6" width="12" height="12" rx="2" pathLength={1} /> : <circle cx="12" cy="12" r="4" pathLength={1} />}
      </svg>
    );
  return mark === 'X' ? (
    <svg className="mt-mark x" viewBox="0 0 24 24" aria-hidden>
      <path d="M6 6 L18 18" pathLength={1} />
      <path d="M18 6 L6 18" pathLength={1} />
    </svg>
  ) : (
    <svg className="mt-mark o" viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="6.5" pathLength={1} />
    </svg>
  );
}
