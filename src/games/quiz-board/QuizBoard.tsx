import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import { getLang, t } from '../../i18n';
import { buzz as vibrate, celebrate, sfx } from '../../lib/fx';
import { useHeld } from '../../lib/hold';
import { usePersistentState } from '../../lib/storage';
import { useTapGuard } from '../../lib/tapGuard';
import { useCrewButton } from '../../lib/turn';
import { useShared } from '../../net/shared';
import { canSeal } from '../../net/table';
import { OldApps } from '../../premium/RulesBits';
import type { GameProps } from '../types';
import type { Text } from './clues';
import { addPlayers, boardForPlayer, buzz, canBuzz, cleanBoard, close, end, FULL, isDone, judge, newBoard, pick, ranking, reveal, showAnswer, rebaseBuzz, validGuestBuzz, type Board, type Contestant } from './logic';

type Act = (fn: (b: Board) => Board) => void;
const tr = (x: Text) => x[getLang()] ?? x.en;
/** How fast a clue appears: letters per second (about reading-out speed). */
const LETTERS_PER_S = 18;
const TICK_MS = 300;

/* ---------------- One phone ---------------- */

export default function QuizBoard({ players, exit }: GameProps) {
  const [b, setB] = usePersistentState<Board | null>('quiz-board:game', null, cleanBoard);
  useCrewButton('crew');
  const crew: Contestant[] = players.map((p) => ({ id: p.id, name: p.name, color: p.color }));
  const key = crew.map((p) => p.id).join();
  // Someone added to the crew mid-game plays from now on.
  useEffect(() => {
    setB((cur) => (cur ? addPlayers(cur, crew) : cur));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const act: Act = (fn) => setB((cur) => (cur ? fn(cur) : cur));
  if (!b) return <Start onStart={() => setB(newBoard(crew))} />;
  if (b.over) return <End b={b} again={() => setB(newBoard(crew))} exit={exit} />;
  return <Master b={b} act={act} local />;
}

/* ---------------- Rooms ---------------- */

interface Shared {
  b: Board | null;
}
const guestMove = (cur: Shared, next: Shared, from: string) => !!cur.b && !!next.b && validGuestBuzz(cur.b, next.b, from);
// A buzz made while the host's state moved on (another buzz, the quizmaster's tap): put on the current one.
const rebase = (cur: Shared, base: Shared, next: Shared, from: string): Shared | null => {
  const b = cur.b && base.b && next.b ? rebaseBuzz(cur.b, base.b, next.b, from) : null;
  return b ? { ...cur, b } : null;
};

/** What a player's phone is sent: no clue before it is read out, no answer before it is shown. */
const forPlayer = (s: Shared): Shared => (s.b ? { b: boardForPlayer(s.b) } : s);

export function QuizBoardOnline() {
  const { state, set, room, isHost, myId } = useShared<Shared>('qb', { b: null }, undefined, undefined, guestMove, rebase, forPlayer);
  useCrewButton(!state.b && isHost ? 'room' : null);
  // The host is the quizmaster; everyone else plays.
  // Only phones with sealed messages: an old app's gets nothing of this game, so it doesn't play.
  const crew: Contestant[] = room.members.filter((m) => !m.host && canSeal(m)).map((m) => ({ id: m.id, name: m.name, color: m.color }));
  const key = crew.map((p) => p.id).join();
  const b = state.b ? cleanBoard(state.b) : null;
  useEffect(() => {
    if (isHost && b) set((s) => (s.b ? { b: addPlayers(s.b, crew) } : s));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, key, !!b]);
  const act: Act = (fn) => set((s) => (s.b ? { b: fn(s.b) } : s));

  if (!b) {
    if (isHost) return <Start onStart={() => set({ b: newBoard(crew) })} need={crew.length ? undefined : t('Waiting for players to join the room…')} notice={<OldApps members={room.members} />} />;
    const host = room.members.find((m) => m.host)?.name;
    return (
      <div className="bd">
        <div className="connecting">
          <h2 className="bd-title">{t('Quiz Board')}</h2>
          <p className="lead">{host ? t('Waiting for {name} to start…', { name: host }) : t('Waiting for the host to start…')}</p>
        </div>
      </div>
    );
  }
  if (b.over) return <End b={b} again={isHost ? () => set({ b: newBoard(crew) }) : undefined} />;
  return isHost ? <Master b={b} act={act} /> : <Player b={b} me={myId} act={act} />;
}

/* ---------------- Screens ---------------- */

function Start({ onStart, need, notice }: { onStart: () => void; need?: string; notice?: ReactNode }) {
  return (
    <div className="bd">
      <div className="bd-head center">
        <h2 className="bd-title">{t('Quiz Board')}</h2>
        <p className="lead">{t('Five categories, 25 clues. Pick one, read it, and the fastest buzz answers.')}</p>
      </div>
      {notice}
      <div className="sticky-action">
        {need ? (
          <p className="lead center">{need}</p>
        ) : (
          <BigButton size="xl" onClick={onStart}>
            {t('Start')}
          </BigButton>
        )}
      </div>
    </div>
  );
}

/**
 * Whether the quizmaster sees the answer under the clue. On their own phone in a room: always.
 * On the one shared phone: once someone buzzed (to judge them) or the answer is out.
 */
export const answerShown = (o: Pick<NonNullable<Board['open']>, 'answer' | 'buzz'>, local?: boolean) => !local || !!o.answer || !!o.buzz;

/** The quizmaster's phone: picks, reveals and judges (on one phone, also taps who buzzed). */
function Master({ b, act, local }: { b: Board; act: Act; local?: boolean }) {
  const held = useHeld();
  const o = b.open;
  const clue = o ? b.clues[o.i] : null;
  useBuzzSound(b);
  // The clue appears a step at a time; this phone is the clock for everyone (Shot-o-Clock: it waits).
  const len = clue ? tr(clue.q).length : 1;
  useEffect(() => {
    if (!o || o.shown >= FULL || held || o.buzz || o.answer) return;
    const step = (FULL * LETTERS_PER_S * TICK_MS) / 1000 / Math.max(1, len);
    const id = window.setInterval(() => act((x) => reveal(x, step)), TICK_MS);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o?.i, o && o.shown >= FULL, held, len, o?.buzz, o?.answer]);
  // "End the game" comes up where "Back to the board" was: a double tap doesn't end it.
  const guard = useTapGuard();
  const [peek, setPeek] = useState(false);
  useEffect(() => setPeek(false), [o?.i]);

  const name = (id?: string | null) => b.players.find((p) => p.id === id);
  if (!o || !clue) {
    const turn = name(b.turn);
    return (
      <div className="bd qb">
        <Flash b={b} />
        <Scores b={b} />
        <p className="lead center qb-hint">{turn ? t('{name} picks a clue.', { name: turn.name }) : t('Pick a clue.')}</p>
        <Grid b={b} onPick={(i) => act((x) => pick(x, i))} />
        <div className="sticky-action">
          <BigButton variant="glass" onClick={() => guard.ready() && act(end)}>
            {t('End the game')}
          </BigButton>
        </div>
      </div>
    );
  }
  const by = name(o.buzz);
  return (
    <div className="bd qb">
      <Flash b={b} />
      <Scores b={b} />
      {/* The clue sits in the middle of the room between the scores and the buttons; the answer hangs below it. */}
      <div className="qb-stage">
        <ClueCard b={b} />
        {/* Always this tall, so what shows below never moves anything. */}
        <p className="pq-answer qb-answer" style={{ visibility: answerShown(o, local) ? 'visible' : 'hidden' }}>
          <span>{t('Answer')}</span> {tr(clue.a)}
        </p>
      </div>
      {peek && (
        <p className="pq-answer qb-peek" role="status">
          <span>{t('Answer')}</span> {tr(clue.a)}
        </p>
      )}
      <div className="sticky-action qb-foot">
        <div className="qb-mid">
          {o.answer ? null : by ? (
            <p key={by.id} className="pq-buzzed" style={{ '--chip': by.color } as CSSProperties}>
              {t('{name} buzzed', { name: by.name })}
            </p>
          ) : local ? (
            <>
              <p className="lead center">{t('Who buzzed first? Tap them.')}</p>
              <div className="qb-who">
                {b.players.map((p) => (
                  <button key={p.id} type="button" className="qb-chip" style={{ '--chip': p.color } as CSSProperties} disabled={!canBuzz(b, p.id)} onClick={() => act((x) => buzz(x, p.id))}>
                    {p.name}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="pq-waiting">{t('Buzzers are open…')}</p>
          )}
        </div>
        <div className="qb-btns">
          {o.answer ? (
            <BigButton
              size="xl"
              className="qb-wide"
              onClick={() => {
                guard.mark();
                act(close);
              }}
            >
              {t('Back to the board')}
            </BigButton>
          ) : by ? (
            <>
              <BigButton variant="danger" onClick={() => act((x) => judge(x, o.i, by.id, false))}>
                {t('Wrong')}
              </BigButton>
              <BigButton onClick={() => act((x) => judge(x, o.i, by.id, true))}>{t('Right')}</BigButton>
            </>
          ) : (
            <>
              {local ? (
                <button
                  type="button"
                  className="big-btn big-btn-lg big-btn-glass qb-hold"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    setPeek(true);
                  }}
                  onPointerUp={() => setPeek(false)}
                  onPointerCancel={() => setPeek(false)}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  {t('Peek at the answer')}
                </button>
              ) : null}
              <BigButton variant="glass" className={local ? undefined : 'qb-wide'} onClick={() => act(showAnswer)}>
                {t('Nobody knows')}
              </BigButton>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** A player's phone in a room: the board, the clue and a buzzer. */
function Player({ b, me, act }: { b: Board; me: string; act: Act }) {
  const o = b.open;
  useBuzzSound(b);
  const name = (id?: string | null) => b.players.find((p) => p.id === id);
  const self = name(me);
  if (!o) {
    const turn = name(b.turn);
    return (
      <div className="bd qb">
        <Flash b={b} />
        <Scores b={b} me={me} />
        <p className="lead center qb-hint">{turn ? (turn.id === me ? t('Your pick: tell the quizmaster.') : t('{name} picks a clue.', { name: turn.name })) : t('Waiting for the quizmaster…')}</p>
        <Grid b={b} />
      </div>
    );
  }
  const can = canBuzz(b, me);
  const by = name(o.buzz);
  const mine = by?.id === me;
  const out = o.out.includes(me);
  return (
    <div className={`bd qb${mine ? ' answering' : ''}`}>
      <Flash b={b} />
      <Scores b={b} me={me} />
      <ClueCard b={b} />
      {o.answer ? (
        <p className="pq-answer qb-answer">
          <span>{t('Answer')}</span> {tr(b.clues[o.i].a)}
        </p>
      ) : (
        <p key={o.buzz ?? 'status'} className={`pq-buzz-status${mine ? ' mine' : ''}`}>
          {!self
            ? t('You’re watching this game.')
            : mine
              ? t('You buzzed: answer now')
              : by
                ? t('{name} buzzed', { name: by.name })
                : out
                  ? t('You’re out on this clue.')
                  : t('Buzz when you know it')}
        </p>
      )}
      <div className="pq-buzz-room">
        <button
          type="button"
          className={`pq-buzzer${can ? '' : ' off'}${by ? ' locked' : ''}${mine ? ' mine' : ''}`}
          style={(by ? { '--chip': by.color } : self ? { '--chip': self.color } : {}) as CSSProperties}
          disabled={!can}
          onPointerDown={() => {
            if (!can) return;
            vibrate([60, 40, 60]);
            act((x) => buzz(x, me));
          }}
          aria-label={t('Buzz')}
        >
          <span className="pq-buzzer-cap" />
        </button>
      </div>
    </div>
  );
}

function Grid({ b, onPick }: { b: Board; onPick?: (i: number) => void }) {
  return (
    <div className="qb-grid" role="grid" aria-label={t('Quiz Board')}>
      {b.cats.map((c, col) => (
        <div key={col} className="qb-col" role="row">
          <div className="qb-cat" role="columnheader">
            {tr(c)}
          </div>
          {b.clues.map((cl, i) =>
            cl.cat !== col ? null : (
              <button key={i} type="button" role="gridcell" className={`qb-cell${isDone(b, i) ? ' done' : ''}`} disabled={!onPick || isDone(b, i)} onClick={() => onPick?.(i)} aria-label={`${tr(c)} ${cl.value}`}>
                {isDone(b, i) ? '' : cl.value}
              </button>
            ),
          )}
        </div>
      ))}
    </div>
  );
}

function ClueCard({ b }: { b: Board }) {
  const o = b.open!;
  const clue = b.clues[o.i];
  return (
    <div className="pq-card qb-card">
      <div className="pq-meta">
        <span>{tr(b.cats[clue.cat])}</span>
        <span className="qb-value">{clue.value}</span>
      </div>
      <Reveal key={o.i} text={tr(clue.q)} shown={o.shown} paused={!!o.buzz} />
    </div>
  );
}

/** The clue, letter by letter up to the shared share; a phone that opens mid-clue starts where it is. */
function Reveal({ text, shown, paused }: { text: string; shown: number; paused?: boolean }) {
  const target = shown >= FULL ? text.length : Math.floor((text.length * shown) / FULL);
  const [typed, setTyped] = useState(target);
  useEffect(() => {
    if (typed >= target) {
      if (typed > target) setTyped(target);
      return;
    }
    if (paused) return;
    const id = window.setTimeout(() => setTyped((n) => Math.min(target, n + 1)), 1000 / (LETTERS_PER_S * 1.4));
    return () => window.clearTimeout(id);
  }, [typed, target, paused]);
  return (
    <p className="qb-clue" aria-live="polite">
      <span>{text.slice(0, typed)}</span>
      {/* The rest keeps its place, so the card doesn't grow while it's read out. */}
      <span className="qb-clue-rest" aria-hidden="true">
        {text.slice(typed)}
      </span>
    </p>
  );
}

function Scores({ b, me }: { b: Board; me?: string }) {
  return (
    <ul className="qb-scores">
      {b.players.map((p) => (
        <li key={p.id} className={`${p.id === me ? 'me' : ''}${b.open?.buzz === p.id ? ' buzzed' : ''}${b.open?.out.includes(p.id) ? ' out' : ''}`} style={{ '--chip': p.color } as CSSProperties}>
          <span className="qb-scores-name">{p.name}</span>
          <span className="qb-scores-n">{b.scores[p.id] ?? 0}</span>
        </li>
      ))}
    </ul>
  );
}

/** Someone buzzed: a pop on every phone. */
function useBuzzSound(b: Board) {
  const last = useRef(b.open?.buzz ?? null);
  const who = b.open?.buzz ?? null;
  useEffect(() => {
    if (who && who !== last.current) {
      sfx.pop();
      vibrate([40, 30, 40]);
    }
    last.current = who;
  }, [who]);
}

/** How long a verdict shows (.pq-verdict in global.css). */
const VERDICT_MS = 1700;

/** Right or wrong, big on every phone, once per verdict (not one from before this screen opened). */
function Flash({ b }: { b: Board }) {
  const v = b.last;
  const [first] = useState(() => v?.n);
  // The verdict that has finished showing: until then it covers the board and takes every tap, so no
  // clue is opened (or judged) behind it, as in Pub Quiz.
  const [shown, setShown] = useState(first);
  useEffect(() => {
    if (!v || v.n === first) return;
    if (v.right) sfx.tada();
    else sfx.boo();
    vibrate(v.right ? [40, 40, 80] : [80, 40, 80]);
    const n = v.n;
    const id = window.setTimeout(() => setShown(n), VERDICT_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per verdict
  }, [v?.n]);
  const p = v && b.players.find((x) => x.id === v.id);
  if (!v || !p || v.n === first || v.n === shown) return null;
  return createPortal(
    <div key={v.n} className={`pq-verdict hold ${v.right ? 'right' : 'wrong'}`} style={{ '--chip': p.color } as CSSProperties} role="status">
      <span className="pq-verdict-mark">
        <svg viewBox="0 0 52 52" aria-hidden="true">
          {v.right ? (
            <path d="M15 27.5l7.5 7.5L38 18.5" pathLength={1} />
          ) : (
            <>
              <path d="M18 18l16 16" pathLength={1} />
              <path d="M34 18L18 34" pathLength={1} />
            </>
          )}
        </svg>
      </span>
      <div className="pq-verdict-text">
        <span className="pq-verdict-word">{`${v.right ? '+' : '−'}${v.value}`}</span>
        <span className="pq-verdict-name">{p.name}</span>
      </div>
    </div>,
    document.body,
  );
}

function End({ b, again, exit }: { b: Board; again?: () => void; exit?: () => void }) {
  const order = ranking(b);
  const winners = order.filter((p) => p.place === 1);
  useEffect(() => {
    if (order.length) celebrate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="bd">
      <Finished game="quiz-board" end winner={winners.length === 1 ? winners[0].id : null} />
      <div className="bd-head center">
        <span className="kicker">{Object.keys(b.done).length >= b.clues.length ? t('Board cleared') : t('Game over')}</span>
        <h2 className="bd-title big">{winners.length ? t('{name} wins', { name: winners.map((p) => p.name).join(' & ') }) : t('Game over')}</h2>
      </div>
      <ol className="vr-results">
        {order.map((p) => (
          <li key={p.id} className={p.place === 1 ? 'won' : ''}>
            <span className="pq-dot" style={{ background: p.color }} />
            <span className="vr-results-name">{p.name}</span>
            <span className="vr-results-n">{p.score}</span>
          </li>
        ))}
      </ol>
      <EndActions again={again} againLabel={t('New board')} exit={exit} />
    </div>
  );
}
