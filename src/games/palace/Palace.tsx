import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useCrewButton, useYourTurn } from '../../lib/turn';
import { RowIcon } from '../../components/Icons';
import BigButton from '../../components/BigButton';
import { CardFace } from '../../components/PlayingCard';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { cardName, rankLabel, type Card } from '../../lib/cards';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { randomInt } from '../../lib/random';
import { load, save } from '../../lib/storage';
import { useRoom } from '../../net/RoomProvider';
import { useChanged, useFreshMoves, useMoveNumbers, useResync } from '../../net/sync';
import { savedFor } from '../../net/saved';
import { useApp } from '../../state/AppState';
import { apply, deal, fits, MAX_PLAYERS, MIN_PLAYERS, same, TABLE, viewFor, type Act, type Entry, type Game, type Need, type View } from './logic';
import { allowedPalace, CLASSIC_PALACE, cleanPalace, isClassic, type PalaceRules } from './premium';
import RulesPanel, { cleanSetup, rulesText } from './RulesPanel';
import { OldPhones, useMay, useStored, Standings } from '../../premium/RulesBits';
import { outdated } from '../../net/protocol';
import { unlocked } from '../../premium/catalog';
import { getEntitlements } from '../../premium/store';
import { addGame, cleanTour, newTour, tourOver, type Tour } from '../../premium/tournament';
import Finished from '../../components/Finished';
import Avatar from '../../components/Avatar';
import { usePhotoOf } from '../../net/photos';
import Glyph from '../../components/Glyph';
import { flyCopy } from '../../lib/cardFly';

/* ---------------- Messages between phones ---------------- */

interface Seat {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

interface Match {
  game: Game;
  seats: Seat[];
  /** No table phone: the host plays too, and every phone shows the stock and the pile itself. */
  tableless?: boolean;
  /** Premium: a tournament over several games (the score before the game in play). */
  tour?: Tour;
}

type PhoneView = View & { seats: Seat[]; tableless: boolean; tour?: Tour };

/** A new deal with these rules (the classic game keeps its shape: no rules in it). */
const dealWith = (players: number, rules: PalaceRules) => {
  const g = deal(players, randomInt(0, players - 1));
  return isClassic(rules) ? g : { ...g, rules };
};
/** Tournament points for a finished game: 1 for the winner. */
const pointsOf = (v: { winner: number | null; sides: unknown[] }) => v.sides.map((_, i) => (i === v.winner ? 1 : 0));

/** `n` numbers a phone's moves; `ack` tells that phone which of its moves the host has seen. */
type Msg = { g: 'pl'; type: 'view'; view: PhoneView | null; ack?: number } | { g: 'pl'; type: 'act'; act: Act; n: number } | { g: 'pl'; type: 'sync' };

const isMsg = (d: unknown): d is Msg => typeof d === 'object' && d !== null && (d as Msg).g === 'pl';

const STORE_KEY = 'palace:match';

const phoneView = (m: Match, id: string): PhoneView => ({
  ...viewFor(m.game, m.seats.findIndex((s) => s.id === id)),
  seats: m.seats,
  tableless: !!m.tableless,
  ...(m.tour ? { tour: cleanTour(m.tour, m.seats.length) ?? undefined } : {}),
});

/** Rules from storage or another phone, checked again (a damaged one can't break the game). */
function checkedMatch(m: Match | null): Match | null {
  if (!m) return m;
  const { rules, dir, ...game } = m.game;
  const tour = m.tour && cleanTour(m.tour, m.seats.length);
  return {
    ...m,
    game: { ...game, ...(rules ? { rules: cleanPalace(rules) } : {}), ...(dir === -1 ? { dir } : {}) } as Game,
    tour: tour ?? undefined,
  };
}
const checkedView = (v: PhoneView | null): PhoneView | null => (v?.rules ? { ...v, rules: cleanPalace(v.rules) } : v);

function applyFrom(m: Match, fromId: string, act: Act): Match {
  const who = m.seats.findIndex((s) => s.id === fromId);
  if (who < 0) return m;
  const game = apply(m.game, who, act);
  return game === m.game ? m : { ...m, game };
}

/**
 * Host phone: the table. It owns the game, applies the players' moves and sends every phone
 * only what it may see: its own hand, everyone's face-up cards, and how many cards the others hold.
 */
function usePalace() {
  const room = useRoom();
  const isHost = room.role === 'host';
  const myId = room.myId ?? '';
  const { onGame, sendTo, sendToHost, members, code } = room;
  const [match, setMatch] = useState<Match | null>(() => checkedMatch(savedFor<Match>(STORE_KEY, 'match', isHost, code)));
  const [guestView, setGuestView] = useState<PhoneView | null>(null);
  const matchRef = useRef(match);
  matchRef.current = match;
  // Already read above when the room code is known; otherwise once it is.
  const restored = useRef(isHost && !!code);

  useEffect(() => {
    if (!isHost || !code || restored.current) return;
    restored.current = true;
    const saved = load<{ code: string; match: Match } | null>(STORE_KEY, null);
    if (saved?.code === code) setMatch(checkedMatch(saved.match));
  }, [isHost, code]);

  useEffect(() => {
    if (isHost && code && restored.current) save(STORE_KEY, match ? { code, match } : null);
  }, [isHost, code, match]);

  // A move is sent again until the host confirms it has seen it (also after a dropped connection).
  // Moves are numbered, so the host applies each one only once.
  const nextMove = useMoveNumbers();
  const pending = useRef<{ act: Act; n: number; timer?: number } | null>(null);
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
    sendToHost({ g: 'pl', type: 'act', act: p.act, n: p.n } satisfies Msg);
    p.timer = window.setTimeout(sendPending, 2500);
  }, [sendToHost]);

  const act = useCallback(
    (a: Act) => {
      if (isHost) {
        // Through the ref, like the guests' moves, so moves arriving at the same moment all count.
        if (!matchRef.current) return;
        const next = applyFrom(matchRef.current, myId, a);
        matchRef.current = next;
        setMatch(next);
        return;
      }
      clearPending();
      pending.current = { act: a, n: nextMove() };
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
      if (data.type === 'act') {
        if (fresh(fromId, data.n) && matchRef.current) {
          const next = applyFrom(matchRef.current, fromId, data.act);
          matchRef.current = next;
          setMatch(next);
        }
        acks.current.set(fromId, Math.max(acks.current.get(fromId) ?? 0, data.n));
      }
      if (data.type === 'act' || data.type === 'sync') {
        const m = matchRef.current;
        sendTo(fromId, { g: 'pl', type: 'view', view: m ? phoneView(m, fromId) : null, ack: acks.current.get(fromId) } satisfies Msg);
      }
    });
  }, [isHost, onGame, sendTo, fresh]);

  useEffect(() => {
    if (!isHost) return;
    for (const m of members) {
      if (m.id === myId || !m.online) continue;
      sendTo(m.id, { g: 'pl', type: 'view', view: match ? phoneView(match, m.id) : null, ack: acks.current.get(m.id) } satisfies Msg);
    }
  }, [isHost, match, members, myId, sendTo]);

  // Guest: take the views, and ask again whenever one could have been missed.
  const ask = useCallback(() => sendToHost({ g: 'pl', type: 'sync' } satisfies Msg), [sendToHost]);
  const take = useChanged(setGuestView);
  useEffect(() => {
    if (isHost) return;
    return onGame((data) => {
      if (!isMsg(data) || data.type !== 'view') return;
      if (pending.current && data.ack != null && data.ack >= pending.current.n) clearPending();
      take(checkedView(data.view));
    });
  }, [isHost, onGame, take]);
  useResync(!isHost, ask);
  // Back online: a move still waiting goes out again right away.
  useEffect(() => {
    if (!isHost && room.status === 'open') sendPending();
  }, [isHost, room.status, sendPending]);

  const view = isHost ? (match ? phoneView(match, myId) : null) : guestView;
  // Through the ref too (like moves), so a move arriving at the same moment can't bring back the old match.
  const replaceMatch = useCallback((next: (m: Match | null) => Match | null) => {
    const m = next(matchRef.current);
    matchRef.current = m;
    setMatch(m);
  }, []);
  return { room, isHost, view, act, setMatch, replaceMatch, connected: isHost || room.status === 'open' };
}

/* ---------------- Screen ---------------- */

export default function Palace() {
  const { room, isHost, view, act, setMatch, replaceMatch, connected } = usePalace();
  const known = useApp().knows('palace');
  const [tableless, setTableless] = useState(false);
  const [setup, setSetup] = useStored('palace:setup', cleanSetup);
  const may = useMay();
  useFeedback(view);
  // Setting up: new players join the room (its code is in the crew sheet).
  useCrewButton(!view && isHost ? 'room' : null);

  if (!view) {
    if (!isHost) {
      const host = room.members.find((m) => m.host);
      return (
        <div className="pl">
          <div className="connecting">
            <div className="connecting-emoji">🏰</div>
            <h2 className="bd-title">{t('Palace')}</h2>
            <p className="lead">{host ? t('Waiting for {name} to deal…', { name: host.name }) : t('Waiting for the host to deal…')}</p>
          </div>
        </div>
      );
    }
    // With a table phone the host's phone lies in the middle and everyone else plays.
    // Without one the host plays too, and every phone shows the stock and the pile.
    // Everyone in the room: a phone that's locked for a moment still plays.
    const people = room.members.filter((m) => tableless || !m.host);
    const ready = people.slice(0, MAX_PLAYERS);
    return (
      <div className="pl">
        <div className="bd-head">
          <span className="kicker">{tableless ? t('Everyone plays on their own phone') : t('This phone is the table')}</span>
          <h2 className="bd-title big">{t('Palace')}</h2>
          {!known && <p className="lead">{t('Get rid of all your cards: first your hand, then the three face-up cards, then the three face-down ones, blind.')}</p>}
        </div>
        <ul className="member-list">
          {ready.map((m) => (
            <li key={m.id} className="member-row">
              <span className="player-avatar" style={{ '--chip': m.color } as CSSProperties}>
                <Avatar name={m.name} color={m.color} photo={m.photo} />
              </span>
              <span className="member-text">
                <span className="member-name">{m.name}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="settings-list">
          <Tap className={`setting-row${tableless ? '' : ' on'}`} onClick={() => setTableless(!tableless)} ariaLabel={t('Table phone in the middle')}>
            <span className="setting-emoji" aria-hidden="true">
              <RowIcon name="phone" />
            </span>
            <span className="setting-text">
              <span className="setting-label">{t('Table phone in the middle')}</span>
              <span className="setting-hint">
                {tableless
                  ? t('Off: you play too. Every phone shows the stock, the pile and the others’ table cards.')
                  : t('This phone shows the pile and everyone’s face-up cards. Everyone else plays on their own phone.')}
              </span>
            </span>
            <span className="switch">
              <span className="switch-knob" />
            </span>
          </Tap>
        </div>
        <RulesPanel setup={setup} onChange={setSetup} />
        <OldPhones members={room.members} custom={!isClassic(allowedPalace(setup.rules, may))} />
        {people.length > MAX_PLAYERS && <p className="notice">{t('Max {max} players. The first {max} play.', { max: MAX_PLAYERS })}</p>}
        {!known && <p className="fine-print">{t('Turn order is the order above. A random player deals first.')}</p>}
        <div className="sticky-action">
          <BigButton
            size="xl"
            disabled={ready.length < MIN_PLAYERS}
            onClick={() => {
              // Premium is checked as the game starts: without it, the classic game.
              // A phone with an older app would play the classic rules: then the classic game for everyone.
              const rules = outdated(room.members).length ? CLASSIC_PALACE : allowedPalace(setup.rules, may);
              const games = may('palace.tournament') ? setup.tour : 0;
              setMatch({
                game: dealWith(ready.length, rules),
                seats: ready.map((m) => ({ id: m.id, name: m.name, avatar: m.avatar, color: m.color })),
                tableless,
                ...(games ? { tour: newTour(games, ready.length) } : {}),
              });
            }}
          >
            {ready.length < MIN_PLAYERS ? t('Waiting for players…') : t('Deal the cards')}
          </BigButton>
        </div>
      </div>
    );
  }

  return (
    <>
      {view.me < 0 ? <TableView view={view} /> : view.phase === 'setup' ? <Setup view={view} act={act} /> : <PlayerView view={view} act={act} connected={connected} />}
      {view.phase === 'over' && view.winner != null && (
        <Over
          view={view}
          isHost={isHost}
          onNewGame={() => setMatch(null)}
          // A tournament goes on with the next game: Premium and the rules checked again.
          onNextGame={() =>
            replaceMatch((m) => {
              if (!m?.tour || !unlocked('palace.tournament', getEntitlements())) return null;
              const tour = addGame(m.tour, pointsOf(m.game));
              if (tourOver(tour)) return null;
              const rules = outdated(room.members).length ? CLASSIC_PALACE : allowedPalace(m.game.rules ?? CLASSIC_PALACE, (id) => unlocked(id, getEntitlements()));
              return { ...m, game: dealWith(m.seats.length, rules), tour };
            })
          }
        />
      )}
    </>
  );
}

/* ---------------- Words ---------------- */

const nameOf = (view: PhoneView, i: number) => view.seats[i]?.name ?? t('Someone');

function needText(need: Need) {
  if (need.kind === 'any') return t('Anything goes');
  if (need.kind === 'max7') return t('7 or lower');
  if (need.kind === 'max') return t('{rank} or lower', { rank: rankLabel(need.v) });
  return t('{rank} or higher', { rank: rankLabel(need.v) });
}

const group = (cards: Card[]) => (cards.length > 1 ? `${cards.length}× ${rankLabel(cards[0].value)}` : cardName(cards[0]));

function entryText(e: Entry, view: PhoneView) {
  const name = nameOf(view, e.by);
  if (e.k === 'take') {
    if (e.cleared) return t('{name} can’t play, and it’s the same cards going round again: the pile is cleared away.', { name });
    if (e.how === 'risk' && e.failed) return t('{name} risked it: {card} doesn’t fit. Takes the pile ({n} cards).', { name, card: cardName(e.failed), n: e.n });
    if (e.how === 'blind' && e.failed) return t('{name} turned over {card}: no luck. Takes the pile ({n} cards).', { name, card: cardName(e.failed), n: e.n });
    return t('{name} takes the pile ({n} cards).', { name, n: e.n });
  }
  const cards = group(e.cards);
  let text =
    e.from === 'risk'
      ? t('{name} risked it: {card} fits', { name, card: cards })
      : e.from === 'down'
        ? t('{name} turned over {card}: it fits', { name, card: cards })
        : t('{name} plays {cards}.', { name, cards });
  if (e.burn) text += ` ${t('The pile is cleared')}`;
  return text;
}

function turnText(view: PhoneView) {
  const name = nameOf(view, view.turn);
  if (view.again) return t('{name} goes again', { name });
  return t('{name}’s turn', { name });
}

/* ---------------- The table (host's phone) ---------------- */

function TableView({ view }: { view: PhoneView }) {
  const { fresh, ghost } = usePileFx(view);
  // The table phone shows the stock and the pile, nothing else: the bar keeps just its X.
  useEffect(() => {
    document.documentElement.classList.add('table-phone');
    return () => document.documentElement.classList.remove('table-phone');
  }, []);
  return (
    <div className="pl pl-table fill">
      <section className="pl-felt">
        <div className="pl-felt-row">
          <div className="pl-heap">
            <div className="pl-stack">{view.stock > 0 ? <span className="pcard-face pcard-back" /> : <span className="pl-empty" />}</div>
          </div>
          <div className="pl-heap main">
            <Pile cards={view.pile} fresh={fresh} ghost={ghost} />
          </div>
        </div>
        {ghost?.kind === 'burn' && (
          <span key={ghost.id} className="pl-flash">
            <Glyph name="fire" /> {t('Cleared')}
          </span>
        )}
      </section>
    </div>
  );
}

type Ghost = { cards: Card[]; kind: 'burn' | 'take'; id: string };

/** What the pile animates: the cards just played (land one after the other) and cards leaving it. */
function usePileFx(view: PhoneView) {
  const last = view.log.at(-1);
  // Cards leaving the pile (cleared away, or taken up) stay a moment longer for their exit.
  const prev = useRef(view);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = view;
    const e = view.log.at(-1);
    if (!e || JSON.stringify(e) === JSON.stringify(before.log.at(-1))) return;
    if (view.burned > before.burned && e.k === 'play') setGhost({ cards: [...before.pile, ...e.cards].slice(-4), kind: 'burn', id: JSON.stringify(e) });
    else if (e.k === 'take' && e.cleared) setGhost({ cards: [...before.pile, ...(e.failed ? [e.failed] : [])].slice(-4), kind: 'burn', id: JSON.stringify(e) });
    else if (e.k === 'take') setGhost({ cards: [...before.pile, ...(e.failed ? [e.failed] : [])].slice(-4), kind: 'take', id: JSON.stringify(e) });
  }, [view]);
  useEffect(() => {
    if (!ghost) return;
    const id = window.setTimeout(() => setGhost(null), 1100);
    return () => window.clearTimeout(id);
  }, [ghost]);
  const fresh = last?.k === 'play' && !last.burn ? Math.min(last.cards.length, view.pile.length) : 0;
  return { fresh, ghost };
}

const tiltOf = (c: Card) => ((c.value * 7 + c.suit.length * 3) % 11) - 5;

/**
 * The top cards of the pile, a little messy, top card on top. Cards just played land on it one after
 * the other; a cleared or taken pile flies off.
 */
function Pile({ cards, fresh, ghost }: { cards: Card[]; fresh: number; ghost: Ghost | null }) {
  return (
    <div className="pl-stack pl-pile">
      {!cards.length && <span className="pl-empty" />}
      {cards.map((c, i) => {
        const k = i - (cards.length - fresh);
        return (
          <span
            key={`${c.value}${c.suit}`}
            className={`pl-pile-card${k >= 0 ? ' land' : ''}`}
            style={{ '--d': cards.length - 1 - i, '--tilt': `${tiltOf(c)}deg`, animationDelay: k > 0 ? `${k * 110}ms` : undefined } as CSSProperties}
          >
            <CardFace card={c} />
          </span>
        );
      })}
      {ghost &&
        ghost.cards.map((c, i) => (
          <span
            key={`${ghost.id}${c.value}${c.suit}`}
            className={`pl-pile-card ghost ${ghost.kind}`}
            style={{ '--d': ghost.cards.length - 1 - i, '--tilt': `${tiltOf(c)}deg`, animationDelay: `${i * 50}ms` } as CSSProperties}
          >
            <CardFace card={c} />
          </span>
        ))}
    </div>
  );
}

/** Three face-down cards with the face-up ones on top. */
function Palace3({
  up,
  down,
  onUp,
  onDown,
  selected,
  leaving,
  pick,
}: {
  up: (Card | null)[];
  down: boolean[];
  onUp?: (c: Card) => void;
  onDown?: (i: number) => void;
  selected?: (c: Card) => boolean;
  leaving?: (c: Card) => boolean;
  pick?: 'up' | 'down' | null;
}) {
  return (
    <div className={`pl-palace${pick ? ` pick-${pick}` : ''}`}>
      {Array.from({ length: TABLE }, (_, i) => {
        const u = up[i] ?? null;
        return (
          <div key={i} className="pl-slot">
            {down[i] ? (
              <button type="button" className="pl-slot-down" disabled={pick !== 'down'} onClick={() => onDown?.(i)} aria-label={t('Face-down card')}>
                <span className="pcard-face pcard-back" />
              </button>
            ) : (
              <span className="pl-slot-gone" />
            )}
            {u && (
              <button
                type="button"
                className={`pl-slot-up${selected?.(u) ? ' selected' : ''}${leaving?.(u) ? ' leaving' : ''}`}
                disabled={pick !== 'up'}
                onClick={() => onUp?.(u)}
                aria-label={cardName(u)}
              >
                <CardFace card={u} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- Setup: three hand cards go face up ---------------- */

function Setup({ view, act }: { view: PhoneView; act: (a: Act) => void }) {
  const known = useApp().knows('palace');
  const [chosen, setChosen] = useState<Card[]>([]);
  const mine = view.sides[view.me];
  const hand = sorted(view.hand);
  const waiting = view.sides.filter((s) => !s.ready).length;

  if (mine.ready) {
    return (
      <div className="pl pl-player fill">
        <div className={`pl-status pl-setup-status${known ? '' : ' teach'}`}>
          <span className="pl-status-text">{t('Waiting for the others…')}</span>
          <span className="pl-status-sub">{t('{n} still choosing', { n: waiting })}</span>
        </div>
        <div className="pl-mine">
          <Palace3 up={mine.up} down={mine.down} />
        </div>
        <HandSpread cards={hand} />
        {/* The button's room stays, so the table doesn't grow once you're done. */}
        <div className="pl-actions" aria-hidden="true">
          <BigButton size="xl" disabled className="pl-gone">
            {t('Lay them face up')}
          </BigButton>
        </div>
      </div>
    );
  }

  const toggle = (c: Card) => {
    sfx.pop();
    buzz(10);
    setChosen((x) => (x.some((y) => same(y, c)) ? x.filter((y) => !same(y, c)) : x.length < TABLE ? [...x, c] : x));
  };

  return (
    <div className="pl pl-player fill">
      <div className={`pl-status pl-setup-status mine${known ? '' : ' teach'}`}>
        <span className="pl-status-text">{t('Pick 3 cards to lay face up')}</span>
        <span className="pl-status-sub">{known ? null : t('Usually your best: high cards, 2s, 3s and 10s. You play them once your hand is gone.')}</span>
        {view.rules && <span className="pl-status-sub pl-rules">{t('House rules: {rules}', { rules: rulesText(view.rules) })}</span>}
      </div>
      <div className="pl-mine">
        <Palace3 up={[...chosen, null, null, null].slice(0, TABLE)} down={mine.down} />
      </div>
      <HandSpread cards={hand} isSelected={(c) => chosen.some((y) => same(y, c))} onTap={toggle} />
      <div className="pl-actions">
        <BigButton size="xl" disabled={chosen.length !== TABLE} onClick={() => act({ t: 'setup', up: chosen })}>
          {chosen.length === TABLE ? t('Lay them face up') : t('{n} of 3 picked', { n: chosen.length })}
        </BigButton>
      </div>
    </div>
  );
}

/* ---------------- A player's phone ---------------- */

const sorted = (cards: Card[]) => [...cards].sort((a, b) => a.value - b.value || a.suit.localeCompare(b.suit));

function PlayerView({ view, act, connected }: { view: PhoneView; act: (a: Act) => void; connected: boolean }) {
  const known = useApp().knows('palace');
  const [sel, setSel] = useState<Card[]>([]);
  // Cards on their way to the pile: they fly up first, then the move is sent.
  const [leaving, setLeaving] = useState<Card[]>([]);
  const mine = view.sides[view.me];
  const myTurn = view.turn === view.me && view.phase === 'play';
  useYourTurn(myTurn);
  const hand = sorted(view.hand);
  const up = mine.up.filter((c): c is Card => !!c);
  const zone = hand.length ? 'hand' : up.length ? 'up' : mine.down.some(Boolean) ? 'down' : null;
  const from = zone === 'hand' ? hand : zone === 'up' ? up : [];
  const count = (v: number) => from.filter((c) => c.value === v).length;
  const ok = (c: Card) => fits(view.need, c.value, count(c.value), view.rules);
  const can = zone === 'down' || from.some(ok);
  const selFits = sel.length > 0 && fits(view.need, sel[0].value, sel.length, view.rules);

  // A new state (someone moved) clears the selection.
  const key = JSON.stringify([view.pile, view.hand, view.turn, view.log]);
  useEffect(() => {
    setSel([]);
    setLeaving([]);
  }, [key]);
  const reveal = useReveal(view);

  const tap = (c: Card) => {
    if (!myTurn) return;
    // A chosen card tapped again: play what's chosen (as in Color Clash and Trash).
    if (selFits && sel.some((y) => same(y, c))) return play();
    if (!ok(c)) {
      buzz([30, 30, 30]);
      return;
    }
    sfx.pop();
    buzz(10);
    setSel((x) => {
      if (x.some((y) => same(y, c))) return x.filter((y) => !same(y, c));
      // Only four of a kind fits? Then pick up all four at once (in Hardcore four of a kind don't help).
      if (!fits(view.need, c.value, 1, view.rules)) return view.rules?.mode === 'hardcore' ? x : from.filter((y) => y.value === c.value);
      return x.length && x[0].value === c.value ? [...x, c] : [c];
    });
  };
  const send = (a: Act) => {
    setSel([]);
    act(a);
  };
  const play = (cards = sel) => {
    if (!cards.length || !fits(view.need, cards[0].value, cards.length, view.rules) || leaving.length) return false;
    setLeaving(cards);
    setSel([]);
    // A moment for the cards to leave the hand, short enough not to feel like waiting.
    window.setTimeout(() => act({ t: 'play', cards }), 140);
    return true;
  };
  const isLeaving = (c: Card) => leaving.some((y) => same(y, c));

  const top = view.pile.at(-1);
  let headline: string;
  if (view.phase === 'over') headline = t('Game over');
  else if (!myTurn) headline = turnText(view);
  else if (view.again) headline = t('Go again');
  else if (!can) headline = t('You can’t play');
  else if (zone === 'down') headline = t('Turn over a face-down card');
  else headline = t('Your turn');

  const last = view.log.at(-1);

  return (
    <div className={`pl pl-player fill${view.tableless ? ' tableless' : ''}`}>
      <Opponents view={view} />
      {view.tableless && <MiniTable view={view} />}
      <div className={`pl-status${myTurn ? ' mine' : ''}`}>
        <div className="pl-status-top">
          <span className="pl-mini pl-drop" key={top ? `${top.value}${top.suit}` : 'empty'}>
            {top ? <CardFace card={top} /> : <span className="pl-empty" />}
          </span>
          <span className="pl-status-need">
            {needText(view.need)}
            <small>{t('Stock · {n}', { n: view.stock })}</small>
          </span>
        </div>
        {view.rules && (
          <span className="pl-status-sub pl-rules">
            {rulesText(view.rules)}
            {view.rules.mode === 'chaos' && ` · ${view.dir === -1 ? t('Direction turned round') : t('Direction as dealt')}`}
          </span>
        )}
        <span className="pl-status-text">{headline}</span>
        {/* Always there, empty or not: the table below keeps its size from turn to turn. */}
        <span className="pl-status-sub">{last && (!myTurn || view.again) ? entryText(last, view) : null}</span>
      </div>

      <div className="pl-mine">
        <Palace3
          up={mine.up}
          down={mine.down}
          pick={myTurn ? (zone === 'up' ? 'up' : zone === 'down' ? 'down' : null) : null}
          selected={(c) => sel.some((y) => same(y, c))}
          leaving={isLeaving}
          onUp={tap}
          onDown={(i) => send({ t: 'blind', i })}
        />
      </div>

      <HandSpread
        cards={hand}
        isSelected={(c) => sel.some((y) => same(y, c))}
        isLeaving={isLeaving}
        isDim={myTurn && zone === 'hand' ? (c) => !ok(c) : undefined}
        onTap={zone === 'hand' ? tap : undefined}
        onDrop={
          zone === 'hand' && myTurn
            ? (c) => {
                // Dragged onto the pile: the chosen cards go, or just this one (and its like, if only four fit).
                const cards = sel.some((y) => same(y, c)) ? sel : fits(view.need, c.value, 1, view.rules) ? [c] : from.filter((y) => y.value === c.value);
                return play(cards);
              }
            : undefined
        }
        empty={zone === 'up' ? t('Hand empty: play your face-up cards') : zone === 'down' ? t('Hand empty: play your face-down cards, blind') : undefined}
      />

      <div className={`pl-actions pl-turn-actions${known ? '' : ' teach'}`}>
        {myTurn && !connected ? (
          <BigButton variant="glass" disabled>
            {t('Reconnecting…')}
          </BigButton>
        ) : myTurn && zone === 'down' ? (
          !known && <p className="pl-hint">{t('Tap one of your face-down cards. If it doesn’t fit, you take the pile.')}</p>
        ) : myTurn ? (
          <div className="pl-action-row">
            {!can && (
              <BigButton variant="danger" onClick={() => send({ t: 'take' })}>
                {t('Take the pile')}
              </BigButton>
            )}
            {/* Risking is always allowed while the stock lasts: keep your good cards. */}
            {zone === 'hand' && view.stock > 0 && view.rules?.mode !== 'hardcore' && (
              <BigButton variant="light" className="pl-risk" disabled={leaving.length > 0} onClick={() => send({ t: 'risk' })}>
                {t('Risk it')}
              </BigButton>
            )}
          </div>
        ) : null}
        {myTurn && can && zone !== 'down' && !known && (
          <p className="pl-hint">{selFits ? t('Tap them again or drag them onto the pile') : t('Pick one or more cards of one value')}</p>
        )}
        {myTurn && !can && zone === 'hand' && view.stock > 0 && view.rules?.mode !== 'hardcore' && !known && (
          <p className="pl-hint">{t('Risk it: the top card of the stock goes on the pile. If it doesn’t fit, you take the pile and that card.')}</p>
        )}
      </div>
      {reveal && <Reveal key={reveal.id} {...reveal} />}
    </div>
  );
}

interface RevealInfo {
  id: string;
  card: Card;
  /** Was face down (blind card, risked card): it turns over. */
  flip: boolean;
  text: string;
  good: boolean;
}

/** Your own blind or risked card, a cleared pile or a play-again: shown big for a moment. */
function useReveal(view: PhoneView): RevealInfo | null {
  const seen = useRef(JSON.stringify(view.log.at(-1) ?? null));
  const [info, setInfo] = useState<RevealInfo | null>(null);
  useEffect(() => {
    const e = view.log.at(-1);
    const id = JSON.stringify(e ?? null);
    if (id === seen.current) return;
    seen.current = id;
    if (!e || e.by !== view.me) return;
    if (e.k === 'take') {
      // Going round in circles: the pile is cleared away (the line under the pile says so).
      if (e.cleared) {
        if (e.failed && e.how) setInfo({ id, card: e.failed, flip: true, good: true, text: t('Same cards going round again: the pile is cleared away') });
      } else if (e.failed && e.how) setInfo({ id, card: e.failed, flip: true, good: false, text: t('Doesn’t fit: you take the pile') });
      return;
    }
    const flip = e.from === 'down' || e.from === 'risk';
    const text = e.burn ? t('The pile is cleared. Go again.') : e.again ? t('Go again') : flip ? t('It fits') : '';
    if (flip || text) setInfo({ id, card: e.cards[0], flip, good: true, text });
  }, [view.log, view.me]);
  useEffect(() => {
    if (!info) return;
    const timer = window.setTimeout(() => setInfo(null), 1700);
    return () => window.clearTimeout(timer);
  }, [info]);
  return info;
}

function Reveal({ card, flip, text, good }: RevealInfo) {
  return (
    <div className={`pl-reveal${good ? ' good' : ' bad'}`} aria-live="polite">
      <div className={`pl-reveal-card${flip ? ' flip' : ''}`}>
        <div className="pl-reveal-inner">
          <CardFace card={card} />
          <span className="pcard-face pcard-back" />
        </div>
      </div>
      {text && <span className="pl-reveal-text">{text}</span>}
    </div>
  );
}

/** Without a table phone: everyone else's table cards, small, and how many cards they hold. */
function Opponents({ view }: { view: PhoneView }) {
  const photoOf = usePhotoOf();
  return (
    <div className="pl-opps">
      {view.seats.map((s, i) => {
        if (i === view.me) return null;
        const side = view.sides[i];
        return (
          <div key={s.id} className={`pl-opp${i === view.turn && view.phase === 'play' ? ' turn' : ''}`} style={{ '--chip': s.color } as CSSProperties}>
            <div className="pl-seat-head">
              <span className="pl-seat-avatar"><Avatar name={s.name} color={s.color} photo={photoOf(s.id)} /></span>
              <span className="pl-seat-name">{s.name}</span>
              <span className="pl-opp-hand" aria-label={t('{n} in hand', { n: side.hand })}>
                🂠 {side.hand}
              </span>
            </div>
            <Palace3 up={side.up} down={side.down} />
          </div>
        );
      })}
    </div>
  );
}

/** Without a table phone: the stock, the pile and what's needed, on every phone. */
function MiniTable({ view }: { view: PhoneView }) {
  const { fresh, ghost } = usePileFx(view);
  return (
    <section className="pl-felt mini">
      <div className="pl-felt-row">
        <div className="pl-heap">
          <div className="pl-stack">{view.stock > 0 ? <span className="pcard-face pcard-back" /> : <span className="pl-empty" />}</div>
        </div>
        <div className="pl-heap main pl-drop">
          <Pile cards={view.pile} fresh={fresh} ghost={ghost} />
        </div>
        <span className="pl-need">{needText(view.need)}</span>
      </div>
      {ghost?.kind === 'burn' && (
        <span key={ghost.id} className="pl-flash">
          <Glyph name="fire" /> {t('Cleared')}
        </span>
      )}
    </section>
  );
}

/**
 * Your hand, spread out to fill the space: one row while it fits, more rows (overlapping, so each
 * card's corner shows) once the hand grows. Cards get as big as the space allows.
 */
export function HandSpread({
  cards,
  isSelected,
  isLeaving,
  isDim,
  onTap,
  onDrop,
  empty,
}: {
  cards: Card[];
  isSelected?: (c: Card) => boolean;
  isLeaving?: (c: Card) => boolean;
  isDim?: (c: Card) => boolean;
  onTap?: (c: Card) => void;
  /** A card dragged onto the pile (an element marked .pl-drop). */
  /** A card let go of over the pile; says whether it's played. */
  onDrop?: (c: Card) => boolean;
  empty?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // A card held by a finger: where it went (a tap if it hardly moved).
  const [drag, setDrag] = useState<{ key: string; x: number; y: number; dx: number; dy: number; id: number } | null>(null);
  const moved = useRef(false);
  /** The card just let go of over the pile: hidden at once (a copy flies on from where it was let go). */
  const [dropped, setDropped] = useState<string | null>(null);
  const [box, setBox] = useState({ w: 320, h: 220 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = cards.length;
  const LIFT = 18;
  const SHOW = 0.36; // how much of a card in a back row stays visible
  const MAX_TILT = 9; // degrees, for the outer cards of a one-row fan
  // As one fanned row, as in a real hand, while the cards stay a good size (each showing its corner);
  // only a big hand goes into a second row (or more), each row overlapping the one behind it.
  const sizeFor = (rows: number) => {
    const per = Math.ceil(n / rows);
    const byH = (box.h - LIFT) / (1.4 * (1 + (rows - 1) * SHOW));
    // A fanned row needs some room at the sides for the tilted outer cards.
    const byW = box.w / (1 + (per - 1) * 0.34 + (rows === 1 && per > 1 ? 0.3 : 0));
    return { rows, per, cw: Math.min(112, byH, byW) };
  };
  let best = sizeFor(1);
  for (let rows = 2; rows <= Math.min(4, Math.max(1, n)) && best.cw < 62; rows++) {
    const next = sizeFor(rows);
    if (next.cw > best.cw) best = next;
  }
  const { rows, per, cw } = best;
  const ch = cw * 1.4;
  const shift = ch * SHOW;
  const height = ch + (rows - 1) * shift;
  const fan = rows === 1 && n > 1;
  const pad = fan ? cw * 0.15 : 0;
  // Held at the bottom, like a real hand (the outer cards of a fan dip a little lower).
  const top0 = Math.max(LIFT, box.h - height - 4 - (fan ? cw * 0.1 : 0));

  return (
    <div ref={ref} className="pl-hand">
      {n === 0 && empty && <p className="pl-hand-empty">{empty}</p>}
      {cards.map((c, i) => {
        const row = Math.floor(i / per);
        const col = i % per;
        const inRow = Math.min(per, n - row * per);
        const step = inRow > 1 ? Math.min(cw + 8, (box.w - 2 * pad - cw) / (inRow - 1)) : 0;
        const left = (box.w - (cw + step * (inRow - 1))) / 2 + col * step;
        const mid = (inRow - 1) / 2;
        // One row: a gentle fan like a hand of cards.
        const tilt = fan ? Math.min(MAX_TILT, 2.2 * (inRow - 1)) : 0;
        const angle = fan ? ((col - mid) / mid) * tilt : 0;
        const drop = fan ? ((col - mid) / mid) ** 2 * cw * 0.08 : 0;
        const sel = isSelected?.(c) ?? false;
        const gone = isLeaving?.(c) ?? false;
        const k = `${c.value}${c.suit}`;
        const held = drag?.key === k && (Math.abs(drag.dx) > 8 || Math.abs(drag.dy) > 8) ? drag : null;
        return (
          <button
            key={`${c.value}${c.suit}`}
            type="button"
            // Covered on its right by the next card: its bottom corner (that would peek out under
            // the next card's rounded corner) isn't drawn.
            className={`pl-card${sel ? ' selected' : ''}${isDim?.(c) ? ' dim' : ''}${col < inRow - 1 && step < cw * 0.92 ? ' covered' : ''}`}
            style={
              {
                '--cw': `${cw}px`,
                // Placed with transform only (not left/top): moving cards slide without laying out the hand again.
                transform: held
                  ? `translate(${left + held.dx}px, ${top0 + row * shift + held.dy}px) scale(1.06)`
                  : `translate(${left}px, ${top0 + row * shift}px) ${gone ? `translateY(${-ch * 0.9}px) scale(0.85)` : `translateY(${sel ? -LIFT : drop}px) rotate(${angle}deg)`}`,
                opacity: gone || dropped === k ? 0 : undefined,
                zIndex: held ? 99 : i + 1,
                transition: held || dropped === k ? 'none' : undefined,
              } as CSSProperties
            }
            disabled={!onTap}
            onPointerDown={(e) => {
              if (!onDrop) return;
              moved.current = false;
              e.currentTarget.setPointerCapture?.(e.pointerId);
              setDrag({ key: k, x: e.clientX, y: e.clientY, dx: 0, dy: 0, id: e.pointerId });
            }}
            onPointerMove={(e) => {
              if (!drag || drag.id !== e.pointerId) return;
              const dx = e.clientX - drag.x;
              const dy = e.clientY - drag.y;
              if (Math.abs(dx) > 8 || Math.abs(dy) > 8) moved.current = true;
              setDrag({ ...drag, dx, dy });
            }}
            onPointerUp={(e) => {
              if (!drag || drag.id !== e.pointerId) return;
              setDrag(null);
              if (!moved.current) return;
              const under = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.closest('.pl-drop'));
              if (!under || !onDrop) return;
              // Played: on from right where it was let go onto the pile, no sliding back to the hand first.
              const card = e.currentTarget;
              const from = card.getBoundingClientRect();
              if (!onDrop(c)) return;
              flyCopy(card, from, under.closest('.pl-drop')!.getBoundingClientRect(), { duration: 240 });
              setDropped(k);
            }}
            onPointerCancel={() => setDrag(null)}
            onClick={() => {
              // A drag isn't a tap.
              if (moved.current) {
                moved.current = false;
                return;
              }
              onTap?.(c);
            }}
            aria-label={cardName(c)}
          >
            <CardFace card={c} />
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- Game over ---------------- */

function Over({ view, isHost, onNewGame, onNextGame }: { view: PhoneView; isHost: boolean; onNewGame: () => void; onNextGame: () => void }) {
  // The tournament with this game counted (stored once the next game is dealt).
  const tour = view.tour && addGame(view.tour, pointsOf(view));
  const photoOf = usePhotoOf();
  const w = view.winner!;
  const order = view.seats
    .map((s, i) => ({ s, i, left: view.sides[i].hand + view.sides[i].up.filter(Boolean).length + view.sides[i].down.filter(Boolean).length }))
    .filter((x) => x.i !== w)
    .sort((a, b) => b.left - a.left);
  return (
    <div className="pl-over">
      <div className="pl-over-card">
        <span className="kicker">{t('Game over')}</span>
      <Finished game="palace" end />
        <h2 className="bd-title big">{w === view.me ? t('You win') : t('{name} wins', { name: nameOf(view, w) })}</h2>
        <ul className="pl-over-list">
          {order.map(({ s, i, left }) => (
            <li key={s.id}>
              <span>
                <Avatar name={s.name} color={s.color} photo={photoOf(s.id)} /> {i === view.me ? t('You') : s.name}
              </span>
              <strong>{t('{n} cards left', { n: left })}</strong>
            </li>
          ))}
        </ul>
        {tour && <Standings names={view.seats.map((s) => s.name)} score={tour.score} best="high" played={tour.played} games={tour.games} unit={(n) => (n === 1 ? t('1 win') : t('{n} wins', { n }))} />}
        {isHost ? (
          tour && !tourOver(tour) ? (
            <BigButton size="xl" onClick={onNextGame}>
              {t('Next game')}
            </BigButton>
          ) : (
            <BigButton size="xl" onClick={onNewGame}>
              {t('New game')}
            </BigButton>
          )
        ) : (
          <p className="lead center">{t('Waiting for the host…')}</p>
        )}
      </div>
    </div>
  );
}

/* ---------------- Sound & vibration ---------------- */

function useFeedback(view: PhoneView | null) {
  const prev = useRef<PhoneView | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = view;
    if (!view || !before || view.phase === 'setup') return;
    const myTurn = view.me >= 0 && view.turn === view.me && view.phase === 'play';
    if (myTurn && (before.turn !== view.me || before.phase !== 'play')) {
      sfx.tick();
      buzz([60, 40, 60]);
    }
    const last = view.log.at(-1);
    if (last && JSON.stringify(last) !== JSON.stringify(before.log.at(-1))) {
      if (last.k === 'take' && last.cleared) {
        sfx.pop();
        buzz(40);
      } else if (last.k === 'take') {
        if (view.me < 0 || last.by === view.me) {
          sfx.boo();
          buzz([80, 60, 160]);
        }
      } else if (last.burn) {
        sfx.pop();
        buzz(40);
      }
    }
    if (view.phase === 'over' && before.phase !== 'over') {
      if (view.winner === view.me || view.me < 0) celebrate();
      else {
        sfx.boo();
        buzz([80, 60, 200]);
      }
    }
  }, [view]);
}
