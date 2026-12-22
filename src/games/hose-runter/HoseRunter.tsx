import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { useCrewButton, useYourTurn } from '../../lib/turn';
import { RowIcon } from '../../components/Icons';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import PlayingCard from '../../components/PlayingCard';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { storeSafe } from '../../lib/native';
import { cardName, type Card } from '../../lib/cards';
import { flyCopy } from '../../lib/cardFly';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { load, save } from '../../lib/storage';
import { useRoom } from '../../net/RoomProvider';
import { canSeal } from '../../net/table';
import { useChanged, useFreshMoves, useMoveNumbers, useResync } from '../../net/sync';
import { savedFor } from '../../net/saved';
import { useApp } from '../../state/AppState';
import Finished from '../../components/Finished';
import {
  applyAction,
  formatPoints,
  MAX_PLAYERS,
  MIN_PLAYERS,
  newGame,
  scoreHand,
  cleanLives,
  MAX_LIVES,
  MIN_LIVES,
  viewFor,
  type Action,
  type GameState,
  type LogEntry,
  type PlayerView,
  type Score,
  type Seat,
} from './logic';
import Avatar from '../../components/Avatar';
import { usePhotoOf } from '../../net/photos';
import Glyph from '../../components/Glyph';
import Stepper from '../../components/Stepper';
import HoseStats from './HoseStatsView';
import { recordGame } from './stats';
import { OldApps, useStored } from '../../premium/RulesBits';

/* ---------------- Messages between phones ---------------- */

/** `n` numbers a phone's moves; `ack` tells that phone which of its moves the host has seen. */
type Msg =
  | { g: 'hr'; type: 'view'; view: PlayerView | null; ack?: number }
  | { g: 'hr'; type: 'action'; action: Action; n: number }
  | { g: 'hr'; type: 'sync' };

const isMsg = (d: unknown): d is Msg => typeof d === 'object' && d !== null && (d as Msg).g === 'hr';

const STORE_KEY = 'hose-runter:game';

/**
 * Host phone: owns the real game state, applies everyone's actions and sends each phone
 * only what it may see. Guests: show the view they get and send their actions to the host.
 */
function useHoseRunter() {
  const room = useRoom();
  const isHost = room.role === 'host';
  const myId = room.myId ?? '';
  const { onGame, sendTo, sendToHost, members, code } = room;

  const [state, setState] = useState<GameState | null>(() => savedFor<GameState>(STORE_KEY, 'state', isHost, code));
  const [guestView, setGuestView] = useState<PlayerView | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  // Already read above when the room code is known; otherwise once it is.
  const restored = useRef(isHost && !!code);

  // Host: the game survives a reload of the host phone (the room reopens with the same code).
  useEffect(() => {
    if (!isHost || !code || restored.current) return;
    restored.current = true;
    const saved = load<{ code: string; state: GameState } | null>(STORE_KEY, null);
    if (saved?.code === code) setState(saved.state);
  }, [isHost, code]);

  useEffect(() => {
    if (isHost && code && restored.current) save(STORE_KEY, state ? { code, state } : null);
  }, [isHost, code, state]);

  // A move is sent again until the host confirms it has seen it (also after a dropped connection).
  // Moves are numbered, so the host applies each one only once.
  const nextMove = useMoveNumbers();
  const pending = useRef<{ action: Action; n: number; timer?: number } | null>(null);
  const clearPending = () => {
    window.clearTimeout(pending.current?.timer);
    pending.current = null;
  };
  // Leaving the game: no more resending.
  useEffect(() => () => clearPending(), []);
  const sendPending = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    window.clearTimeout(p.timer);
    sendToHost({ g: 'hr', type: 'action', action: p.action, n: p.n } satisfies Msg);
    p.timer = window.setTimeout(sendPending, 2500);
  }, [sendToHost]);

  const act = useCallback(
    (action: Action) => {
      if (isHost) {
        if (!stateRef.current) return;
        const next = applyAction(stateRef.current, myId, action);
        stateRef.current = next;
        setState(next);
        return;
      }
      clearPending();
      pending.current = { action, n: nextMove() };
      sendPending();
    },
    [isHost, myId, sendPending, nextMove],
  );

  // Host: apply a move once, and answer the phone it came from straight away (with the move confirmed).
  const fresh = useFreshMoves();
  const acks = useRef(new Map<string, number>());
  useEffect(() => {
    if (!isHost) return;
    return onGame((data, fromId) => {
      if (!isMsg(data) || !fromId) return;
      if (data.type === 'action') {
        if (fresh(fromId, data.n) && stateRef.current) {
          const next = applyAction(stateRef.current, fromId, data.action);
          stateRef.current = next;
          setState(next);
        }
        acks.current.set(fromId, Math.max(acks.current.get(fromId) ?? 0, data.n));
      }
      if (data.type === 'action' || data.type === 'sync') {
        const s = stateRef.current;
        sendTo(fromId, { g: 'hr', type: 'view', view: s ? viewFor(s, fromId) : null, ack: acks.current.get(fromId) } satisfies Msg);
      }
    });
  }, [isHost, onGame, sendTo, fresh]);

  // Host: send every phone its own view whenever something changes (or someone reconnects).
  useEffect(() => {
    if (!isHost) return;
    for (const m of members) {
      if (m.id === myId || !m.online) continue;
      sendTo(m.id, { g: 'hr', type: 'view', view: state ? viewFor(state, m.id) : null, ack: acks.current.get(m.id) } satisfies Msg);
    }
  }, [isHost, state, members, myId, sendTo]);

  // Guest: take the views, and ask again whenever one could have been missed.
  const ask = useCallback(() => sendToHost({ g: 'hr', type: 'sync' } satisfies Msg), [sendToHost]);
  const take = useChanged(setGuestView);
  useEffect(() => {
    if (isHost) return;
    return onGame((data) => {
      if (!isMsg(data) || data.type !== 'view') return;
      if (pending.current && data.ack != null && data.ack >= pending.current.n) clearPending();
      take(data.view);
    });
  }, [isHost, onGame, take]);
  useResync(!isHost, ask);
  // Back online: a move still waiting goes out again right away.
  useEffect(() => {
    if (!isHost && room.status === 'open') sendPending();
  }, [isHost, room.status, sendPending]);

  const view = isHost ? (state ? viewFor(state, myId) : null) : guestView;
  const connected = isHost || room.status === 'open';
  return { room, isHost, myId, view, act, setState, connected };
}

/* ---------------- Screen ---------------- */

export default function HoseRunter() {
  const { room, isHost, myId, view, act, setState, connected } = useHoseRunter();
  // Each phone follows its own setting: whoever knows the game skips the explanations.
  const known = useApp().knows('hose-runter');
  const [allowPass, setAllowPass] = useState(false);
  // Free for everyone (master spec 6.2): how many lives each player starts with, kept for next time.
  const [lives, setLives] = useStored('hose-runter:lives', cleanLives);
  const [tableless, setTableless] = useState(false);
  useFeedback(view, myId);
  // Setting up: new players join the room (its code is in the crew sheet).
  useCrewButton(!view && isHost ? 'room' : null);

  if (!view) {
    if (!isHost) {
      const host = room.members.find((m) => m.host);
      return (
        <div className="hr">
          <div className="connecting">
            <div className="connecting-emoji">{storeSafe ? '🎯' : '👖'}</div>
            <h2 className="bd-title">{t('Pants Down')}</h2>
            <p className="lead">{host ? t('Waiting for {name} to deal…', { name: host.name }) : t('Waiting for the host to deal…')}</p>
          </div>
          <HoseStats myId={myId} />
        </div>
      );
    }
    // With a table phone the host's phone lies in the middle and everyone else plays.
    // Without one the host plays too, and every phone shows the middle cards.
    // Everyone in the room: a phone that's locked for a moment still plays.
    // Hands go only to phones with sealed messages (an old app's gets none, so it isn't dealt in).
    const people = room.members.filter((m) => (tableless || !m.host) && canSeal(m));
    const ready = people.slice(0, MAX_PLAYERS);
    // Everyone's row stays put when the switch below is flipped (the host's says whether it's the
    // table), so nothing on the screen jumps.
    const rows = room.members.filter((m) => m.host || ready.includes(m));
    return (
      <div className="hr">
        <div className="bd-head">
          <span className="kicker">{tableless ? t('Everyone plays on their own phone') : t('This phone is the table')}</span>
          <h2 className="bd-title big">{t('Pants Down')}</h2>
          {!known && (
            <p className="lead">
              {t('Everyone sees only their own cards. Collect points in one suit, don’t end up lowest. {lives} lives each.', { lives })}
            </p>
          )}
        </div>
        <ul className="member-list">
          {rows.map((m) => {
            const table = m.host && !tableless;
            return (
              <li key={m.id} className={`member-row${table ? ' hr-table-row' : ''}`}>
                <span className="player-avatar" style={{ '--chip': m.color } as CSSProperties}>
                  <Avatar name={m.name} color={m.color} photo={m.photo} />
                </span>
                <span className="member-text">
                  <span className="member-name">{m.name}</span>
                </span>
                {table ? (
                  <span className="hr-table-tag">
                    <RowIcon name="phone" /> {t('Table')}
                  </span>
                ) : (
                  <span className="hr-lives">
                    <Hearts n={lives} />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <OldApps members={room.members} />
        {people.length > MAX_PLAYERS && <p className="notice">{t('Max {max} players. The first {max} play.', { max: MAX_PLAYERS })}</p>}
        {!known && <p className="fine-print">{t('Turn order is the order above. A random player deals first.')}</p>}
        <div className="panel nf-opts">
          <Stepper label={t('Lives')} value={lives} min={MIN_LIVES} max={MAX_LIVES} name={String} onChange={setLives} />
        </div>
        <div className="settings-list">
          <Tap className={`setting-row${tableless ? '' : ' on'}`} onClick={() => setTableless(!tableless)} ariaLabel={t('Table phone in the middle')}>
            <span className="setting-emoji" aria-hidden="true">
              <RowIcon name="phone" />
            </span>
            <span className="setting-text">
              <span className="setting-label">{t('Table phone in the middle')}</span>
              <span className="setting-hint">{t('This phone shows the middle cards and doesn’t play. Off: it plays too.')}</span>
            </span>
            <span className="switch">
              <span className="switch-knob" />
            </span>
          </Tap>
          <Tap className={`setting-row${allowPass ? ' on' : ''}`} onClick={() => setAllowPass(!allowPass)} ariaLabel={t('Allow passing')}>
            <span className="setting-emoji" aria-hidden="true">
              <RowIcon name="pass" />
            </span>
            <span className="setting-text">
              <span className="setting-label">{t('Allow passing')}</span>
              <span className="setting-hint">{t('House rule for big groups: skip your turn instead of swapping (“schieben”).')}</span>
            </span>
            <span className="switch">
              <span className="switch-knob" />
            </span>
          </Tap>
        </div>
        <HoseStats myId={myId} />
        <div className="sticky-action">
          <BigButton
            size="xl"
            disabled={ready.length < MIN_PLAYERS}
            onClick={() =>
              setState(newGame(ready.map((m) => ({ id: m.id, name: m.name, avatar: m.avatar, color: m.color })), undefined, { allowPass, lives }))
            }
          >
            {ready.length < MIN_PLAYERS ? t('Waiting for players…') : t('Deal the cards')}
          </BigButton>
        </div>
      </div>
    );
  }

  if (view.phase === 'reveal' || view.phase === 'over') {
    return <Reveal view={view} myId={myId} isHost={isHost} onNext={() => act({ type: 'next' })} onNewGame={() => setState(null)} />;
  }
  // The host only plays when the game was dealt without a table phone.
  if (isHost && !view.seats.some((s) => s.id === myId)) return <HostTable view={view} />;
  return <Table view={view} myId={myId} act={act} connected={connected} />;
}

/* ---------------- Host phone: the table in the middle ---------------- */

/**
 * The host's phone lies in the middle of the table and doesn't play: only the green felt with the
 * middle cards, big and sideways (read from both long sides), and in the corner who's on. Everything
 * else is on the players' own phones.
 */
function HostTable({ view }: { view: PlayerView }) {
  const photoOf = usePhotoOf();
  const seat = (id: string) => view.seats.find((s) => s.id === id);
  const dealerPhase = view.phase === 'dealer';
  const who = seat(dealerPhase ? view.dealerId : view.turnId);
  // The bar over the game keeps just its X (html.table-phone, global.css).
  useEffect(() => {
    document.documentElement.classList.add('table-phone');
    return () => document.documentElement.classList.remove('table-phone');
  }, []);
  return (
    <div className="hr hr-host fill">
      <section className="hr-felt hr-felt-side">
        <div className="hr-felt-cards">
          {(dealerPhase ? [null, null, null] : view.middle).map((c, i) => (
            <span key={c ? `m${i}-${cardName(c)}` : `b${i}`} className="hr-side">
              <PlayingCard card={c} faceUp={!!c} size="xl" />
            </span>
          ))}
        </div>
        {/* Who's on, on the felt and turned like the cards. */}
        {who && (
          <span key={who.id} className="hr-table-turn" style={{ '--chip': who.color } as CSSProperties} aria-label={t('{name}’s turn', { name: who.name })}>
            <Avatar name={who.name} color={who.color} photo={photoOf(who.id)} />
          </span>
        )}
      </section>
    </div>
  );
}

/* ---------------- Player phone: the middle, your hand, actions ---------------- */

function Table({ view, myId, act, connected }: { view: PlayerView; myId: string; act: (a: Action) => void; connected: boolean }) {
  const known = useApp().knows('hose-runter');
  const [pickHand, setPickHand] = useState<number | null>(null);
  const [pickMiddle, setPickMiddle] = useState<number | null>(null);
  const [fanOpen, setFanOpen] = useState(false);
  const seat = (id: string) => view.seats.find((s) => s.id === id);
  const me = seat(myId);
  const myTurn = view.turnId === myId;
  useYourTurn(myTurn);
  const dealerPhase = view.phase === 'dealer';
  const dealer = seat(view.dealerId);
  const turnSeat = seat(view.turnId);
  const stopper = view.stopperId ? seat(view.stopperId) : null;
  const score = view.hand.length === 3 ? scoreHand(view.hand) : null;
  const playing = me && !me.out;
  // The dealer deciding: their three cards big in the middle of the screen, not down in the hand.
  const deciding = dealerPhase && myTurn && !!playing;

  // Clear the selection whenever the table changes; the cards fold only when your own change (not
  // each time someone else swaps or the turn moves on).
  const tableKey = JSON.stringify([view.middle, view.hand, view.turnId]);
  const handKey = JSON.stringify(view.hand);
  // Cards on their way after your swap: hidden where they were until the new table comes back.
  const [leaving, setLeaving] = useState<{ hand: number[]; middle: number[] } | null>(null);
  useEffect(() => {
    setPickHand(null);
    setPickMiddle(null);
    setLeaving(null);
  }, [tableKey]);
  useEffect(() => setFanOpen(false), [handKey]);
  const felt = useRef<HTMLDivElement>(null);
  const fan = useRef<HTMLDivElement>(null);

  /** Your swap shows at once: the cards fly across (the table catches up when the host answers). */
  const fly = (hand: number[], middle: number[]) => {
    const h = fan.current?.querySelectorAll<HTMLElement>('.hr-fan-card');
    const m = felt.current?.querySelectorAll<HTMLElement>('.hr-card');
    if (!h || !m) return;
    hand.forEach((hi, k) => {
      const mi = middle[k];
      const a = h[hi];
      const b = m[mi];
      if (!a || !b) return;
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      flyCopy(a, ra, rb, { duration: 420, delay: k * 50 });
      flyCopy(b, rb, ra, { duration: 420, delay: k * 50 });
    });
    setLeaving({ hand, middle });
  };

  const send = (a: Action) => {
    if (a.type === 'swap1') fly([a.hand], [a.middle]);
    else if (a.type === 'swapAll') fly([0, 1, 2], [0, 1, 2]);
    // The cards fold once the new ones are in (see handKey): the flying copies land where they show.
    setPickHand(null);
    setPickMiddle(null);
    act(a);
  };

  let headline: string;
  if (dealerPhase) headline = myTurn ? t('You’re dealing. Keep these cards?') : t('{name} deals and checks their cards…', { name: dealer?.name ?? '' });
  else if (myTurn) headline = stopper ? t('Last turn. Swap one or all.') : t('Your turn');
  else headline = t('{name} is swapping…', { name: turnSeat?.name ?? '' });

  return (
    <div className="hr hr-player fill">
      <Seats view={view} myId={myId} />

      <div className={`hr-status${myTurn ? ' mine' : ''}`}>
        {/* STOP sits next to the round, so the line never pushes the table down. */}
        <div className="hr-status-top">
          <span className="hr-status-round">{t('Round {round}: {name} deals', { round: view.round, name: dealer?.name ?? '' })}</span>
          {stopper && (
            <span className="hr-stop-banner">
            <Glyph name="hand" /> {stopper.id === myId ? t('You said STOP') : t('{name} said STOP', { name: stopper.name })}</span>
          )}
        </div>
        <span className="hr-status-text">{headline}</span>
      </div>

      {/* While the dealer decides, the others see the middle still face down (as on the table phone). */}
      {dealerPhase && !deciding && (
        <section className="hr-felt">
          <span className="hr-zone-label">{t('Middle')}</span>
          <div className="hr-felt-cards">
            {[0, 1, 2].map((i) => (
              <PlayingCard key={i} card={null} faceUp={false} size="lg" />
            ))}
          </div>
        </section>
      )}

      {!dealerPhase && (
        <section className="hr-felt">
          <span className="hr-zone-label">{t('Middle')}</span>
          <div ref={felt} className="hr-felt-cards">
            {view.middle.map((c, i) => (
              <CardButton
                key={`m${i}-${cardName(c)}`}
                card={c}
                selected={pickMiddle === i}
                leaving={!!leaving?.middle.includes(i)}
                disabled={!myTurn}
                onClick={() => setPickMiddle(pickMiddle === i ? null : i)}
              />
            ))}
          </div>
        </section>
      )}

      {/* What the last player did: a line of its own under the middle, never over its cards. */}
      {!deciding && <LastMove log={view.log} seats={view.seats} myId={myId} />}

      {deciding && (
        <section className="hr-decide" aria-live="polite">
          <span className="hr-decide-ask">{t('Keep them or put them in the middle?')}</span>
          <div className="hr-decide-cards">
            {view.hand.map((c, i) => (
              <span key={`d${i}-${cardName(c)}`} className="hr-decide-card" style={{ '--i': i - (view.hand.length - 1) / 2 } as CSSProperties}>
                <PlayingCard card={c} size="lg" />
              </span>
            ))}
          </div>
          {score && (
            <span className="hr-decide-score">
              {t('{points} points', { points: formatPoints(score.points) })}
              {score.kind !== 'suit' && <ScoreBadge score={score} />}
            </span>
          )}
        </section>
      )}

      {!playing && <p className="notice">{me ? t('You’re out. Watch the others finish.') : t('You’re watching this game.')}</p>}

      {playing && (
        <div className="sticky-action hr-bottom">
          {!deciding && (
            <>
              <HandFan
                ref={fan}
                leaving={leaving?.hand}
                cards={view.hand}
                open={fanOpen}
                onToggle={() => setFanOpen(!fanOpen)}
                selected={pickHand}
                selectable={myTurn && !dealerPhase}
                onPick={(i) => setPickHand(pickHand === i ? null : i)}
              />
              <span className="hr-hand-label">
                {t('Your cards')}
                {score && <strong>, {t('{points} points', { points: formatPoints(score.points) })}</strong>}
                {score && score.kind !== 'suit' && <ScoreBadge score={score} />}
                {/* Picked up: put them down again (here, under the cards, never over them). */}
                {fanOpen && (
                  <button type="button" className="hr-fan-close" onClick={() => setFanOpen(false)}>
                    {t('Put them down')}
                  </button>
                )}
              </span>
            </>
          )}

          {deciding ? (
            connected ? (
              <div className="hr-actions">
                <BigButton size="xl" onClick={() => send({ type: 'keep' })}>
                  {t('Keep these')}
                </BigButton>
                <BigButton variant="glass" onClick={() => send({ type: 'toss' })}>
                  {t('Put them in the middle')}
                </BigButton>
                {!known && <p className="fine-print center">{t('In the middle, you must play the next three cards instead, whatever they are.')}</p>}
              </div>
            ) : (
              <BigButton variant="glass" disabled>
                {t('Reconnecting…')}
              </BigButton>
            )
          ) : (
            // The buttons' room stays when it isn't your turn: the middle above keeps its size.
            <div className={`hr-actions hr-turn-actions${view.allowPass ? ' with-pass' : ''}${known ? '' : ' teach'}`}>
              {!connected ? (
                <BigButton variant="glass" disabled>
                  {t('Reconnecting…')}
                </BigButton>
              ) : pickHand !== null && pickMiddle !== null ? (
                <BigButton size="xl" onClick={() => send({ type: 'swap1', hand: pickHand, middle: pickMiddle })}>
                  {t('Swap {mine} ↔ {middle}', { mine: cardName(view.hand[pickHand]), middle: cardName(view.middle[pickMiddle]) })}
                </BigButton>
              ) : (
                <>
                  {!known && myTurn && (
                    <p className="hr-hint">{fanOpen ? t('Tap one of your cards and one in the middle to swap.') : t('Tap your cards to pick them up.')}</p>
                  )}
                  <div className="hr-action-row">
                    <BigButton variant="light" disabled={!myTurn} onClick={() => send({ type: 'swapAll' })}>
                      {t('Swap all 3')}
                    </BigButton>
                    {view.stopperId ? (
                      // Someone said Stop: your last turn. Happy with your cards? Stay.
                      <BigButton variant="glass" disabled={!myTurn || !view.canPass} onClick={() => send({ type: 'pass' })}>
                        {t('Stay')}
                      </BigButton>
                    ) : (
                      <BigButton variant="danger" disabled={!myTurn || !view.canStop} onClick={() => send({ type: 'stop' })}>
                        {t('Stop')}
                      </BigButton>
                    )}
                  </div>
                  {/* Under Swap and Stop, so nothing above moves; not in the first round. */}
                  {view.allowPass && !view.stopperId && (
                    <BigButton variant="glass" disabled={!myTurn || !view.canPass} onClick={() => send({ type: 'pass' })}>
                      {t('Pass')}
                    </BigButton>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Your three cards, held like a real hand at the bottom of the screen: a tight fan.
 * Tap to pick them up (they spread out); then tap one to choose it for a swap.
 */
function HandFan({
  ref,
  leaving,
  cards,
  open,
  onToggle,
  selected,
  selectable,
  onPick,
}: {
  ref: RefObject<HTMLDivElement | null>;
  leaving?: number[];
  cards: Card[];
  open: boolean;
  onToggle: () => void;
  selected: number | null;
  selectable: boolean;
  onPick: (i: number) => void;
}) {
  return (
    <div ref={ref} className={`hr-fan${open ? ' open' : ''}`}>
      {cards.map((c, i) => (
        <Tap
          key={`h${i}-${cardName(c)}`}
          className={`hr-fan-card${selected === i ? ' selected' : ''}${leaving?.includes(i) ? ' leaving' : ''}`}
          style={{ '--i': i - (cards.length - 1) / 2 } as CSSProperties}
          ariaLabel={cardName(c)}
          onClick={() => {
            // Picking them up with a tap on one: that one is already chosen (no second tap).
            if (!open) {
              onToggle();
              if (selectable) onPick(i);
            } else if (selectable) onPick(i);
            else onToggle();
          }}
        >
          <PlayingCard card={c} size="lg" />
        </Tap>
      ))}
    </div>
  );
}

function CardButton({ card, selected, leaving, disabled, onClick }: { card: Card; selected: boolean; leaving?: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <Tap className={`hr-card${selected ? ' selected' : ''}${leaving ? ' leaving' : ''}`} onClick={onClick} disabled={disabled} ariaLabel={cardName(card)}>
      <PlayingCard card={card} size="lg" />
    </Tap>
  );
}

function ScoreBadge({ score }: { score: Score }) {
  const label = { feuer: t('Fire'), hose: t('Pants Down'), triple: '30½', suit: '' }[score.kind];
  return label ? <span className={`hr-badge ${score.kind}`}>{label}</span> : null;
}

/* ---------------- Players strip ---------------- */

function Seats({ view, myId }: { view: PlayerView; myId: string }) {
  const photoOf = usePhotoOf();
  return (
    <div className="hr-seats">
      {view.seats.map((s) => (
        <div
          key={s.id}
          className={`hr-seat${s.id === view.turnId && view.phase !== 'reveal' ? ' turn' : ''}${s.out ? ' out' : ''}`}
          style={{ '--chip': s.color } as CSSProperties}
        >
          <span className="hr-seat-avatar">
            {s.out ? <Glyph name="skull" /> : <Avatar name={s.name} color={s.color} photo={photoOf(s.id)} />}
            {s.id === view.dealerId && !s.out && <span className="hr-dealer">{t('D')}</span>}
            {s.id === view.stopperId && (
              <span className="hr-stopper">
                <Glyph name="hand" />
              </span>
            )}
          </span>
          <span className="hr-seat-name">{s.id === myId ? t('You') : s.name}</span>
          <Lives seat={s} />
        </div>
      ))}
    </div>
  );
}

/** Lives as hearts (more than five: one heart and the number, so a seat never overflows). */
function Hearts({ n }: { n: number }) {
  if (n > 5)
    return (
      <>
        <Glyph name="heart" fill="currentColor" />
        {n}
      </>
    );
  return (
    <>
      {Array.from({ length: Math.max(0, n) }, (_, i) => (
        <Glyph key={i} name="heart" fill="currentColor" />
      ))}
    </>
  );
}

function Lives({ seat }: { seat: Seat }) {
  if (seat.out) return <span className="hr-lives out">{t('out')}</span>;
  return (
    <span className="hr-lives" aria-label={t('{n} lives', { n: seat.lives })}>
      <Hearts n={seat.lives} />
    </span>
  );
}

function LastMove({ log, seats, myId }: { log: LogEntry[]; seats: Seat[]; myId: string }) {
  const last = log.at(-1);
  // An empty line before the first move: the table above keeps its size once there is one.
  if (!last) return <p className="hr-last" />;
  // "You" and "{name}" are separate texts: other languages conjugate differently.
  const me = last.by === myId;
  const name = seats.find((s) => s.id === last.by)?.name ?? t('Someone');
  let text: string;
  switch (last.kind) {
    case 'keep':
      text = me ? t('You kept the first cards.') : t('{name} kept the first cards.', { name });
      break;
    case 'toss':
      text = me ? t('You put the first cards in the middle.') : t('{name} put the first cards in the middle.', { name });
      break;
    case 'swapAll':
      text = me ? t('You swapped all three.') : t('{name} swapped all three.', { name });
      break;
    case 'pass':
      text = me ? t('You passed.') : t('{name} passed.', { name });
      break;
    case 'stop':
      text = me ? t('You said STOP. Everyone else gets one more turn.') : t('{name} said STOP. Everyone else gets one more turn.', { name });
      break;
    case 'swap1': {
      const cards = { gave: cardName(last.gave), took: cardName(last.took) };
      text = me ? t('You swapped {gave} for {took}.', cards) : t('{name} swapped {gave} for {took}.', { name, ...cards });
      break;
    }
  }
  return <p key={log.length} className="hr-last pop-in">{text}</p>;
}

/* ---------------- Reveal ---------------- */

function Reveal({ view, myId, isHost, onNext, onNewGame }: { view: PlayerView; myId: string; isHost: boolean; onNext: () => void; onNewGame: () => void }) {
  const r = view.result;
  // Counted once per game: the last round's cards tell this game from the next one in the same room.
  const code = useRoom().code;
  const gameKey = view.phase === 'over' && r ? `${code}:${JSON.stringify(r.hands)}` : null;
  useEffect(() => {
    if (gameKey) recordGame(view.seats, view.winnerId, myId, gameKey);
  }, [gameKey]);
  if (!r) return null;
  const order = Object.keys(r.scores).sort((a, b) => r.scores[b].points - r.scores[a].points);
  const name = (id: string | null) => (id === myId ? t('You') : view.seats.find((s) => s.id === id)?.name ?? '');
  const byMe = r.by === myId;
  const byName = view.seats.find((s) => s.id === r.by)?.name ?? '';
  const over = view.phase === 'over';
  const winner = view.winnerId ? view.seats.find((s) => s.id === view.winnerId) : null;

  const title = over
    ? winner
      ? winner.id === myId
        ? t('You win')
        : t('{name} wins', { name: winner.name })
      : t('Nobody survived')
    : r.endedBy === 'feuer'
      ? byMe
        ? t('Fire from you')
        : t('Fire from {name}', { name: byName })
      : r.endedBy === 'hose'
        ? byMe
          ? t('Pants down from you')
          : t('Pants down from {name}', { name: byName })
        : t('Cards on the table');

  const losers = r.losers.map(name).join(' & ');
  const lead = r.decider
    ? t('Tie at the end. {names} stay in on one life and play a decider round.', { names: losers })
    : r.losers.length !== 1
      ? t('{names} lose a life.', { names: losers })
      : r.losers[0] === myId
        ? t('You lose a life.')
        : t('{name} loses a life.', { name: losers });

  return (
    <div className="hr hr-reveal fill">
      <Seats view={view} myId={myId} />
      {over && <Finished game="hose-runter" end winner={view.winnerId} />}
      <div className="bd-head center">
        <span className="kicker">{over ? t('Game over') : t('Round {round}', { round: view.round })}</span>
        <h2 className="bd-title big">{title}</h2>
        <p className="lead">{lead}</p>
      </div>

      <ul className="hr-results">
        {order.map((id) => {
          const score = r.scores[id];
          const lost = r.losers.includes(id);
          return (
            <li key={id} className={`hr-result${lost ? ' lost' : ''}${id === r.by ? ' winner' : ''}`}>
              <div className="hr-result-head">
                <span className="hr-result-name">{name(id)}</span>
                <ScoreBadge score={score} />
                <span className="hr-result-points">{formatPoints(score.points)}</span>
              </div>
              <div className="hr-result-cards">
                {r.hands[id].map((c, i) => (
                  <PlayingCard key={i} card={c} size="sm" />
                ))}
                <span className="hr-result-note">
                  {r.out.includes(id) ? (
                    t('Out')
                  ) : r.extraLife.includes(id) ? (
                    <>
                      {t('Extra life')} <Hearts n={1} />
                    </>
                  ) : lost ? (
                    <>
                      −1 <Hearts n={1} />
                    </>
                  ) : (
                    ''
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      {over ? (
        <EndActions again={isHost ? onNewGame : undefined} />
      ) : (
      <div className="sticky-action stack">
        {isHost ? (
          <BigButton size="xl" onClick={onNext}>
            {t('Next round →')}
          </BigButton>
        ) : (
          <p className="lead center">{t('Waiting for the host to deal the next round…')}</p>
        )}
      </div>
      )}
    </div>
  );
}

/* ---------------- Sound & vibration on what happens ---------------- */

function useFeedback(view: PlayerView | null, myId: string) {
  const prev = useRef<PlayerView | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = view;
    if (!view || !before) return;
    const becameMyTurn = view.turnId === myId && (before.turnId !== myId || before.phase !== view.phase) && (view.phase === 'turns' || view.phase === 'dealer');
    if (becameMyTurn) {
      sfx.tick();
      buzz([60, 40, 60]);
    }
    if (view.stopperId && !before.stopperId) {
      sfx.boo();
      buzz(120);
    }
    if (view.result && view.result !== before.result && !before.result) {
      if (view.result.endedBy !== 'stop' || view.phase === 'over') celebrate();
      if (view.result.losers.includes(myId)) {
        sfx.boo();
        buzz([80, 60, 200]);
      }
    }
  }, [view, myId]);
}
