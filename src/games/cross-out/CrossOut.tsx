import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import { t } from '../../i18n';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { load, save } from '../../lib/storage';
import { useCrewButton } from '../../lib/turn';
import { useRoom } from '../../net/RoomProvider';
import { savedFor } from '../../net/saved';
import { useChanged, useFreshMoves, useMoveNumbers, useResync } from '../../net/sync';
import { addPlayers, again, applyAction, cleanGame, DEFAULT_SETUP, newGame, NUMBER_CHOICES, ranking, readCircle, readCross, side, TILE_CHOICES, type Action, type Contestant, type Game, type Pt, type Setup } from './logic';
import { useApp } from '../../state/AppState';

/* ---------------- Messages between phones ---------------- */

type Msg =
  | { g: 'xo'; type: 'state'; s: Game | null; ack?: number }
  | { g: 'xo'; type: 'act'; a: Action; n: number }
  | { g: 'xo'; type: 'sync' };
const isMsg = (d: unknown): d is Msg => typeof d === 'object' && d !== null && (d as Msg).g === 'xo';
const STORE_KEY = 'xo:shared';

/**
 * The host phone keeps the game and takes everyone's moves in the order they arrive (so the first
 * circle wins); the others show what they get and send their moves. Several players act at the same
 * time here, so a phone's moves queue up and are sent again until the host has seen them.
 */
function useCrossOut() {
  const room = useRoom();
  const isHost = room.role === 'host';
  const myId = room.myId ?? '';
  const { onGame, sendTo, sendToHost, members, code } = room;
  const online = useCallback((id: string) => !!members.find((m) => m.id === id)?.online, [members]);

  const [state, setState] = useState<Game | null>(() => cleanGame(savedFor<Game>(STORE_KEY, 'state', isHost, code)));
  const stateRef = useRef(state);
  stateRef.current = state;
  const restored = useRef(isHost && !!code);
  useEffect(() => {
    if (!isHost || !code || restored.current) return;
    restored.current = true;
    const saved = load<{ code: string; state: Game } | null>(STORE_KEY, null);
    if (saved?.code === code) setState(cleanGame(saved.state));
  }, [isHost, code]);
  useEffect(() => {
    if (isHost && code && restored.current) save(STORE_KEY, state ? { code, state } : null);
  }, [isHost, code, state]);

  const put = useCallback((next: Game | null) => {
    stateRef.current = next;
    setState(next);
  }, []);

  /* Guest: moves wait in order until the host confirms them. */
  const nextMove = useMoveNumbers();
  const pending = useRef<{ a: Action; n: number }[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    if (!pending.current.length) return;
    for (const p of pending.current) sendToHost({ g: 'xo', type: 'act', a: p.a, n: p.n } satisfies Msg);
    timer.current = window.setTimeout(flush, 2500);
  }, [sendToHost]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const act = useCallback(
    (a: Action) => {
      if (isHost) {
        const s = stateRef.current;
        if (s) put(applyAction(s, myId, a, online));
        return;
      }
      pending.current.push({ a, n: nextMove() });
      flush();
    },
    [isHost, myId, online, put, nextMove, flush],
  );

  /* Host: apply each move once and answer the phone it came from straight away. */
  const fresh = useFreshMoves();
  const acks = useRef(new Map<string, number>());
  useEffect(() => {
    if (!isHost) return;
    return onGame((data, fromId) => {
      if (!isMsg(data) || !fromId) return;
      if (data.type === 'act') {
        // A guest may never skip for everyone: that is the host's call.
        if (fresh(fromId, data.n) && stateRef.current && data.a?.k !== 'skip') put(applyAction(stateRef.current, fromId, data.a, online));
        acks.current.set(fromId, Math.max(acks.current.get(fromId) ?? 0, data.n));
      }
      if (data.type === 'act' || data.type === 'sync') sendTo(fromId, { g: 'xo', type: 'state', s: stateRef.current, ack: acks.current.get(fromId) } satisfies Msg);
    });
  }, [isHost, onGame, sendTo, fresh, put, online]);

  useEffect(() => {
    if (!isHost) return;
    for (const m of members) if (m.id !== myId && m.online) sendTo(m.id, { g: 'xo', type: 'state', s: state, ack: acks.current.get(m.id) } satisfies Msg);
  }, [isHost, state, members, myId, sendTo]);

  /* Guest: take the host's game. */
  const [guestState, setGuestState] = useState<Game | null>(null);
  const take = useChanged(setGuestState);
  useEffect(() => {
    if (isHost) return;
    return onGame((data) => {
      if (!isMsg(data) || data.type !== 'state') return;
      if (data.ack != null) pending.current = pending.current.filter((p) => p.n > data.ack!);
      take(cleanGame(data.s));
    });
  }, [isHost, onGame, take]);
  const ask = useCallback(() => sendToHost({ g: 'xo', type: 'sync' } satisfies Msg), [sendToHost]);
  useResync(!isHost, ask);
  useEffect(() => {
    if (!isHost && room.status === 'open') flush();
  }, [isHost, room.status, flush]);

  return { room, isHost, myId, game: isHost ? state : guestState, act, put, online };
}

/* ---------------- Screen ---------------- */

export default function CrossOutOnline() {
  const { room, isHost, myId, game, act, put, online } = useCrossOut();
  useCrewButton(!game && isHost ? 'room' : null);
  const crew: Contestant[] = room.members.map((m) => ({ id: m.id, name: m.name, color: m.color }));
  const key = crew.map((p) => p.id).join();
  // Someone who joins mid-game plays from now on.
  useEffect(() => {
    if (isHost && game) put(addPlayers(game, crew));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, key, !!game]);

  if (!game) {
    if (isHost) return <Start crew={crew} onStart={(setup) => put(newGame(setup, crew))} />;
    const host = room.members.find((m) => m.host)?.name;
    return (
      <div className="bd">
        <div className="connecting">
          <h2 className="bd-title">{t('Cross Out')}</h2>
          <p className="lead">{host ? t('Waiting for {name} to start…', { name: host }) : t('Waiting for the host to start…')}</p>
        </div>
      </div>
    );
  }
  if (game.winners.length) return <End g={game} again={isHost ? () => put(again(game)) : undefined} />;

  const caller = game.players.find((p) => p.id === game.caller);
  // The host moves the game on when the caller has gone, or nobody is left to look.
  const stuck = isHost && (!online(game.caller) || (game.phase === 'hunt' && !game.players.some((p) => p.id !== game.caller && online(p.id))));
  const skip = stuck ? () => act({ k: 'skip' }) : undefined;
  if (myId === game.caller) return game.phase === 'call' ? <Pick g={game} act={act} /> : <CrossScreen g={game} me={myId} act={act} />;
  return <Hunt g={game} me={myId} act={act} caller={caller?.name ?? ''} skip={skip} />;
}

function Start({ crew, onStart }: { crew: Contestant[]; onStart: (s: Setup) => void }) {
  const known = useApp().knows('cross-out');
  const [setup, setSetup] = useState<Setup>(() => {
    const s = load<Setup>('cross-out:setup', DEFAULT_SETUP);
    return NUMBER_CHOICES.includes(s.numbers) && TILE_CHOICES.includes(s.tiles) ? s : DEFAULT_SETUP;
  });
  const pick = (s: Setup) => {
    setSetup(s);
    save('cross-out:setup', s);
  };
  return (
    <div className="bd">
      <div className="bd-head center">
        <h2 className="bd-title">{t('Cross Out')}</h2>
        {!known && <p className="lead">{t('Call a number and cross out your tiles until someone circles it on the board. Cross out your whole grid first to win.')}</p>}
      </div>
      <div className="dr-opts">
        <p className="xo-opt-label">{t('Numbers on the board')}</p>
        <div className="dr-opt-row" role="radiogroup" aria-label={t('Numbers on the board')}>
          {NUMBER_CHOICES.map((n) => (
            <button key={n} type="button" role="radio" aria-checked={setup.numbers === n} className={`tt-mode${setup.numbers === n ? ' on' : ''}`} onClick={() => pick({ ...setup, numbers: n })}>
              {t('1–{n}', { n })}
            </button>
          ))}
        </div>
        <p className="xo-opt-label">{t('Tiles to cross out')}</p>
        <div className="dr-opt-row" role="radiogroup" aria-label={t('Tiles to cross out')}>
          {TILE_CHOICES.map((n) => (
            <button key={n} type="button" role="radio" aria-checked={setup.tiles === n} className={`tt-mode${setup.tiles === n ? ' on' : ''}`} onClick={() => pick({ ...setup, tiles: n })}>
              {`${side(n)} × ${side(n)}`}
            </button>
          ))}
        </div>
      </div>
      <div className="sticky-action">
        {crew.length < 2 ? (
          <p className="lead center">{t('Waiting for players to join the room…')}</p>
        ) : (
          <BigButton size="xl" onClick={() => onStart(setup)}>
            {t('Start')}
          </BigButton>
        )}
      </div>
    </div>
  );
}

/** The caller names a number still on the board (a plain tap is fine here). */
function Pick({ g, act }: { g: Game; act: (a: Action) => void }) {
  const known = useApp().knows('cross-out');
  const cols = side(g.setup.numbers);
  const found = g.finder ? g.players.find((p) => p.id === g.finder) : null;
  return (
    <div className="bd xo">
      <div className="bd-head center">
        {found && <span className="kicker">{t('You found it')}</span>}
        <h2 className="bd-title">{t('Call a number')}</h2>
        {!known && <p className="lead">{t('Then cross out your tiles until someone circles it.')}</p>}
      </div>
      <div className="xo-pick" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {Array.from({ length: g.setup.numbers }, (_, i) => i + 1).map((n) => {
          const gone = g.circled.includes(n);
          return (
            <button key={n} type="button" className="xo-pick-n" disabled={gone} onClick={() => act({ k: 'call', n })}>
              {n}
            </button>
          );
        })}
      </div>
      <Scores g={g} />
    </div>
  );
}

/* ---------------- Drawing ---------------- */

const ONE_FINGER_MS = 1400;
/** The second line of a cross has to start within this long after the first. */
const PAIR_MS = 2500;

/**
 * A surface you draw on with one finger. More fingers on it at once spoil the stroke (no
 * multi-finger speed-crossing); each finished stroke is handed over in the surface's own pixels.
 */
function useInk(onStroke: (s: Pt[]) => void, enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Set<number>());
  const spoiled = useRef(false);
  const [live, setLive] = useState<Pt[] | null>(null);
  const liveRef = useRef<Pt[] | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const warnTimer = useRef<number | undefined>(undefined);
  const say = useCallback((w: string) => {
    setWarn(w);
    window.clearTimeout(warnTimer.current);
    warnTimer.current = window.setTimeout(() => setWarn(null), ONE_FINGER_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(warnTimer.current), []);
  const at = (e: RPointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const set = (s: Pt[] | null) => {
    liveRef.current = s;
    setLive(s);
  };
  const handlers = {
    onPointerDown: (e: RPointerEvent) => {
      if (!enabled) return;
      fingers.current.add(e.pointerId);
      ref.current?.setPointerCapture?.(e.pointerId);
      if (fingers.current.size > 1) {
        spoiled.current = true;
        set(null);
        say(t('One finger at a time'));
        return;
      }
      spoiled.current = false;
      set([at(e)]);
    },
    onPointerMove: (e: RPointerEvent) => {
      if (!liveRef.current || spoiled.current || !fingers.current.has(e.pointerId)) return;
      set([...liveRef.current, at(e)]);
    },
    onPointerUp: (e: RPointerEvent) => {
      fingers.current.delete(e.pointerId);
      const s = liveRef.current;
      set(null);
      if (!s || spoiled.current) return;
      onStroke(s);
    },
    onPointerCancel: (e: RPointerEvent) => {
      fingers.current.delete(e.pointerId);
      set(null);
    },
  };
  return { ref, handlers, live, warn, say };
}

const pathOf = (s: Pt[]) => s.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');

/** The marks a finished cross leaves in a tile (a hand-drawn look, the same every time). */
const CrossMark = () => (
  <svg className="xo-x" viewBox="0 0 10 10" aria-hidden="true">
    <path d="M2 2.3 8 7.9M7.8 2 2.2 8" />
  </svg>
);

/** The caller's own grid: cross tiles out by drawing an X in each, while the others hunt. */
function CrossScreen({ g, me, act }: { g: Game; me: string; act: (a: Action) => void }) {
  const known = useApp().knows('cross-out');
  const cols = side(g.setup.tiles);
  const mine = g.players.find((p) => p.id === me)?.crossed ?? [];
  // Crosses drawn here show at once; the host's copy catches up (or drops them once the turn is over).
  const [drawn, setDrawn] = useState<number[]>([]);
  useEffect(() => setDrawn([]), [g.called]);
  const crossed = [...new Set([...mine, ...drawn])];
  const first = useRef<{ s: Pt[]; at: number } | null>(null);
  const lastCross = useRef(0);
  const ink = useInk((s) => {
    const el = ink.ref.current;
    if (!el) return;
    const size = el.clientWidth / cols;
    const prev = first.current;
    if (!prev || Date.now() - prev.at > PAIR_MS) {
      first.current = { s, at: Date.now() };
      return;
    }
    first.current = null;
    const v = readCross(prev.s, s, cols, size);
    if (!v.ok) return ink.say(v.why === 'outside' ? t('Keep the cross inside one tile') : t('Draw a cross: two lines, corner to corner'));
    // No spamming: a cross takes a moment to draw, so one right after another is ignored.
    if (Date.now() - lastCross.current < 250 || crossed.includes(v.tile)) return;
    lastCross.current = Date.now();
    const next = [...crossed, v.tile];
    setDrawn((d) => [...d, v.tile]);
    sfx.tick();
    buzz(10);
    act({ k: 'cross', tiles: next });
  }, true);
  const half = first.current && !ink.live ? first.current.s : null;
  return (
    <div className="bd xo">
      <div className="kc-status xo-status">
        <span className="kicker">{t('The others look for')}</span>
        <span className="xo-called">{g.called}</span>
      </div>
      <p className="xo-hint">{ink.warn ?? (known ? ' ' : t('Cross out your tiles: draw an X in each'))}</p>
      <div className="xo-grid xo-draw" ref={ink.ref} {...ink.handlers} style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {Array.from({ length: g.setup.tiles }, (_, i) => (
          <div key={i} className={`xo-tile${crossed.includes(i) ? ' done' : ''}`}>
            {crossed.includes(i) && <CrossMark />}
          </div>
        ))}
        <svg className="xo-ink" aria-hidden="true">
          {half && <path d={pathOf(half)} />}
          {ink.live && <path d={pathOf(ink.live)} />}
        </svg>
      </div>
      <div className="xo-mini-row">
        <MiniBoard g={g} />
        <span className="xo-count">{t('{n} of {total} crossed out', { n: crossed.length, total: g.setup.tiles })}</span>
      </div>
    </div>
  );
}

const WRONG_LOCK_MS = 2000;

/** Everyone else: the board, big. Find the called number and draw a ring round it. */
function Hunt({ g, me, act, caller, skip }: { g: Game; me: string; act: (a: Action) => void; caller: string; skip?: () => void }) {
  const cols = side(g.setup.numbers);
  const hunting = g.phase === 'hunt';
  const [locked, setLocked] = useState(false);
  const [ring, setRing] = useState<number | null>(null);
  useEffect(() => {
    setRing(null);
    setLocked(false);
  }, [g.called]);
  useEffect(() => {
    if (!locked) return;
    const id = window.setTimeout(() => setLocked(false), WRONG_LOCK_MS);
    return () => window.clearTimeout(id);
  }, [locked]);
  const ink = useInk((s) => {
    const el = ink.ref.current;
    if (!el || locked) return;
    const v = readCircle(s, cols, cols, el.clientWidth / cols);
    if (!v.ok) return ink.say(v.why === 'many' ? t('Circle just one number') : t('Draw a ring all the way round the number'));
    // A ring that takes in two numbers counts if one of them is the called one.
    const hit = v.cells.find((c) => g.board[c] === g.called);
    const n = g.board[hit ?? v.cell];
    if (n !== g.called) {
      // A wrong guess costs a moment: no circling everything in reach.
      setLocked(true);
      buzz(60);
      return ink.say(t('Not that one. Wait a moment…'));
    }
    setRing(hit ?? v.cell);
    sfx.tick();
    act({ k: 'circle', n });
  }, hunting && !locked);
  const callerP = g.players.find((p) => p.id === g.caller);
  return (
    <div className="bd xo">
      <div className="kc-status xo-status">
        {hunting ? (
          <>
            <span className="kicker">{t('Find and circle')}</span>
            <span className="xo-called">{g.called}</span>
          </>
        ) : (
          <span className="kicker">{t('{name} is calling a number…', { name: caller })}</span>
        )}
      </div>
      <p className="xo-hint">{ink.warn ?? (hunting ? t('{name} is crossing out', { name: caller }) : ' ')}</p>
      <div className={`xo-board xo-draw${hunting ? '' : ' idle'}${locked ? ' locked' : ''}`} ref={ink.ref} {...ink.handlers} style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, fontSize: `${cols > 8 ? 15 : cols > 6 ? 18 : 22}px` }}>
        {g.board.map((n, i) => (
          <div key={i} className={`xo-cell${g.circled.includes(n) ? ' gone' : ''}${ring === i ? ' ringed' : ''}`}>
            {n}
          </div>
        ))}
        <svg className="xo-ink" aria-hidden="true">
          {ink.live && <path d={pathOf(ink.live)} />}
        </svg>
      </div>
      <div className="xo-mini-row">
        {callerP && <MiniGrid g={g} id={callerP.id} />}
        <Scores g={g} me={me} compact />
      </div>
      {skip && (
        <div className="sticky-action">
          <BigButton variant="glass" onClick={skip}>
            {t('Skip {name}', { name: caller })}
          </BigButton>
        </div>
      )}
    </div>
  );
}

/* ---------------- Small live views ---------------- */

function MiniBoard({ g }: { g: Game }) {
  const cols = side(g.setup.numbers);
  return (
    <div className="xo-mini xo-mini-board" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }} aria-label={t('The board')}>
      {g.board.map((n, i) => (
        <span key={i} className={g.circled.includes(n) ? 'gone' : n === g.called ? 'called' : ''}>
          {n}
        </span>
      ))}
    </div>
  );
}

function MiniGrid({ g, id }: { g: Game; id: string }) {
  const p = g.players.find((q) => q.id === id);
  if (!p) return null;
  const cols = side(g.setup.tiles);
  return (
    <div className="xo-mini-wrap">
      <div className="xo-mini xo-mini-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }} aria-label={t('{name}’s grid', { name: p.name })}>
        {Array.from({ length: g.setup.tiles }, (_, i) => (
          <span key={i} className={p.crossed.includes(i) ? 'done' : ''}>
            {p.crossed.includes(i) && <CrossMark />}
          </span>
        ))}
      </div>
      <span className="xo-mini-name">{p.name}</span>
    </div>
  );
}

function Scores({ g, me, compact }: { g: Game; me?: string; compact?: boolean }) {
  return (
    <ul className={`xo-scores${compact ? ' compact' : ''}`}>
      {g.players.map((p) => (
        <li key={p.id} className={p.id === g.caller ? 'up' : ''}>
          <span className="pq-dot" style={{ background: p.color }} />
          <span className="xo-score-name">{p.id === me ? t('You') : p.name}</span>
          <span className="xo-score-n">
            {p.crossed.length}/{g.setup.tiles}
          </span>
        </li>
      ))}
    </ul>
  );
}

function End({ g, again }: { g: Game; again?: () => void }) {
  const order = ranking(g);
  const winners = g.players.filter((p) => g.winners.includes(p.id));
  useEffect(() => {
    celebrate();
  }, []);
  return (
    <div className="bd">
      <Finished game="cross-out" end winner={winners.length === 1 ? winners[0].id : null} />
      <div className="bd-head center">
        <span className="kicker">{winners.some((p) => p.crossed.length >= g.setup.tiles) ? t('Grid crossed out') : t('The board ran out')}</span>
        <h2 className="bd-title big">{winners.length > 1 ? t('{names} win', { names: winners.map((p) => p.name).join(' & ') }) : t('{name} wins', { name: winners[0]?.name ?? '' })}</h2>
      </div>
      <ol className="vr-results">
        {order.map((p) => (
          <li key={p.id} className={p.place === 1 ? 'won' : ''}>
            <span className="pq-dot" style={{ background: p.color }} />
            <span className="vr-results-name">{p.name}</span>
            <span className="vr-results-n">
              {p.crossed.length}/{g.setup.tiles}
            </span>
          </li>
        ))}
      </ol>
      <EndActions again={again} againLabel={t('New board')} />
    </div>
  );
}
