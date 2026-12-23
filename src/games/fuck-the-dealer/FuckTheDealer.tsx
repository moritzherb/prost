import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import DeckCount from '../../components/DeckCount';
import NextName from '../../components/NextName';
import PlayingCard from '../../components/PlayingCard';
import Suit from '../../components/Suit';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { cardColor, cardName, rankLabel, SUITS, type Card } from '../../lib/cards';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { pick } from '../../lib/random';
import { load, save } from '../../lib/storage';
import { useRoom } from '../../net/RoomProvider';
import { useChanged, useQueuedSend, useResync } from '../../net/sync';
import { savedFor } from '../../net/saved';
import { useApp } from '../../state/AppState';
import { CLASSIC_FTD, direction, guess, newGame, next, nextGuesser, outOf, possible, rulesOf, takeOver, VALUES, type FtdRules, type Game } from './logic';
import { allowedFtd, cleanFtd, lives } from './premium';
import RulesPanel, { amount, typed } from './RulesPanel';
import { OldApps, OldPhones } from '../../premium/RulesBits';
import { BLANK, canSeal } from '../../net/table';
import { outdated } from '../../net/protocol';
import { unlocked, type FeatureId } from '../../premium/catalog';
import { getEntitlements } from '../../premium/store';
import Finished from '../../components/Finished';
import Avatar from '../../components/Avatar';
import { usePhotoOf } from '../../net/photos';
import { useCrewButton } from '../../lib/turn';
import Glyph from '../../components/Glyph';
import type { GlyphName } from '../../lib/glyphs';

/*
 * Played with two phones in a room: the host's phone lies in the middle as the table and
 * shows the piles, big. The second phone is the deck: it goes round to whoever deals, who
 * peeks at the card on it, types in the guesses and moves the game on.
 */

/** The flipped card stays on show this long before it flies onto its pile. */
const LAND_MS = 1100;
const STORE_KEY = 'ftd:session';
const RULES_KEY = 'ftd:rules';

interface Seat {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

interface Session {
  seats: Seat[];
  game: Game;
  /** The phone that's the deck (missing: any guest phone, as saved before it could be chosen). */
  deckId?: string;
  /** The phone that's the table (missing: the host's). Another one when the host's is the deck. */
  tableId?: string;
}

/** `at`: the state the move was made on (see stamp), so a double tap or a tap made on an old state is dropped. */
type Act = ({ t: 'guess'; value: number } | { t: 'next' } | { t: 'take' }) & { at?: string };

/** Where the game stands: a move made on another state than this one is stale. */
const stamp = (g: Game) => [g.deck.length, g.firstGuess ?? '-', g.result ? 'r' : '-', g.handover ? 'h' : '-', g.dealer, g.guesser].join('|');
type Msg = { g: 'ftd'; type: 'state'; session: Session | null } | { g: 'ftd'; type: 'act'; act: Act } | { g: 'ftd'; type: 'sync' };
const isMsg = (d: unknown): d is Msg => typeof d === 'object' && d !== null && (d as Msg).g === 'ftd';

/** A saved or received game with its rules checked again (the caps hold whatever the storage or a phone says). */
const checked = (s: Session | null): Session | null => (s?.game.rules ? { ...s, game: { ...s.game, rules: cleanFtd(s.game.rules) } } : s);

/**
 * What phone `id` is sent. Only the deck phone (the dealer peeks at it) and the table phone (it shows
 * higher or lower) get the card in play; the rest of the deck is only a count, for every phone.
 */
export function sessionFor(s: Session | null, id: string, hostId: string): Session | null {
  if (!s) return s;
  const deckPhone = s.deckId ? s.deckId === id : id !== hostId;
  const tablePhone = s.tableId ? s.tableId === id : id === hostId;
  const top = deckPhone || tablePhone;
  return { ...s, game: { ...s.game, deck: s.game.deck.map((c, i) => (i === 0 && top ? c : BLANK)) } };
}

function apply(s: Session, act: Act): Session {
  // No move in it: a damaged message.
  if (!act || (act.at && act.at !== stamp(s.game))) return s;
  const g = act.t === 'guess' ? guess(s.game, act.value) : act.t === 'next' ? next(s.game, s.seats.length) : takeOver(s.game);
  return g === s.game ? s : { ...s, game: g };
}

/** Host: owns the session and sends it to the deck phone. Deck phone: shows it and sends its moves. */
function useFtd() {
  const room = useRoom();
  const isHost = room.role === 'host';
  const myId = room.myId ?? '';
  const { onGame, sendTo, sendToHost, members, code } = room;
  const [hostSession, setHostSession] = useState<Session | null>(() => checked(savedFor<Session>(STORE_KEY, 'session', isHost, code)));
  const [guestSession, setGuestSession] = useState<Session | null>(null);
  // Already read above when the room code is known; otherwise once it is.
  const restored = useRef(isHost && !!code);

  useEffect(() => {
    if (!isHost || !code || restored.current) return;
    restored.current = true;
    const saved = load<{ code: string; session: Session } | null>(STORE_KEY, null);
    if (saved?.code === code) setHostSession(checked(saved.session));
  }, [isHost, code]);

  useEffect(() => {
    if (isHost && code && restored.current) save(STORE_KEY, hostSession ? { code, session: hostSession } : null);
  }, [isHost, code, hostSession]);

  // A move made while the connection is down goes out once it's back.
  const queued = useQueuedSend(sendToHost);
  const act = useCallback(
    (a: Act) => {
      if (isHost) setHostSession((s) => (s ? apply(s, a) : s));
      else queued({ g: 'ftd', type: 'act', act: a } satisfies Msg);
    },
    [isHost, queued],
  );

  useEffect(() => {
    if (!isHost) return;
    return onGame((data, fromId) => {
      if (!isMsg(data) || !fromId) return;
      // Only the deck phone moves (other phones in the room just watch).
      if (data.type === 'act') setHostSession((s) => (s && (!s.deckId || s.deckId === fromId) ? apply(s, data.act) : s));
    });
  }, [isHost, onGame]);

  useEffect(() => {
    if (!isHost) return;
    return onGame((data, fromId) => {
      if (isMsg(data) && data.type === 'sync' && fromId) sendTo(fromId, { g: 'ftd', type: 'state', session: sessionFor(hostSession, fromId, myId) } satisfies Msg);
    });
  }, [isHost, onGame, sendTo, hostSession, myId]);

  useEffect(() => {
    if (!isHost) return;
    for (const m of members) if (m.id !== myId && m.online) sendTo(m.id, { g: 'ftd', type: 'state', session: sessionFor(hostSession, m.id, myId) } satisfies Msg);
  }, [isHost, hostSession, members, myId, sendTo]);

  // Deck phone: take the state, and ask again whenever an update could have been missed.
  const take = useChanged(setGuestSession);
  useEffect(() => {
    if (isHost) return;
    return onGame((data) => {
      if (isMsg(data) && data.type === 'state') take(checked(data.session));
    });
  }, [isHost, onGame, take]);
  const ask = useCallback(() => sendToHost({ g: 'ftd', type: 'sync' } satisfies Msg), [sendToHost]);
  useResync(!isHost, ask);

  return { room, isHost, myId, session: isHost ? hostSession : guestSession, act, setHostSession };
}

export default function FuckTheDealer() {
  const { room, isHost, myId, session, act, setHostSession } = useFtd();
  if (!session) return isHost ? <Lobby room={room} onStart={setHostSession} /> : <WaitForTable host={room.members.find((m) => m.host)?.name} />;
  const again = isHost ? () => setHostSession(null) : undefined;
  // The deck: the phone picked (saved before it could be picked: any guest's).
  if (session.deckId ? session.deckId === myId : !isHost) return <DeckView session={session} act={act} onAgain={again} />;
  // The table: the host's, or the one standing in for it while the host's is the deck.
  if (session.tableId ? session.tableId === myId : isHost) return <TableView session={session} onAgain={again} />;
  // Neither the deck nor the table: this phone just waits.
  return <WaitForTable host={room.members.find((m) => m.host)?.name} deck={room.members.find((m) => m.id === session.deckId)?.name} />;
}

/* ---------------- Host: pick the first dealer ---------------- */

function Lobby({ room, onStart }: { room: ReturnType<typeof useRoom>; onStart: (s: Session) => void }) {
  const known = useApp().knows('fuck-the-dealer');
  // The players are everyone in the room (a phone that's locked for a moment still plays).
  const players = room.members;
  const [chosen, setDealerId] = useState<string | null>(null);
  const dealerId = chosen && players.some((p) => p.id === chosen) ? chosen : (players[0]?.id ?? '');
  // Any phone can be the deck, this one too (the table then goes on another); a guest's by default.
  const online = room.members.filter((m) => m.online);
  // Only a phone the card in play reaches sealed can be the deck or the table (an older app watches).
  const guests = online.filter((m) => !m.host && canSeal(m));
  const [deckPick, setDeckPick] = useState<string | null>(null);
  const deck = guests.length ? (online.find((m) => m.id === deckPick) ?? guests[0]) : undefined;
  const table = deck?.host ? guests[0] : undefined;
  const decks = guests;
  // New players join the room (its code and QR code are in the crew sheet).
  useCrewButton('room');
  // The host's rules for the next game (Premium; checked again when the game starts).
  const [setup, setSetup] = useState<{ rules: FtdRules; id?: string }>(() => {
    const raw = load<{ rules?: unknown; id?: unknown } | null>(RULES_KEY, null);
    return { rules: cleanFtd(raw?.rules), id: typeof raw?.id === 'string' ? raw.id : undefined };
  });
  const changeRules = (rules: FtdRules, id?: string) => {
    setSetup({ rules, id });
    save(RULES_KEY, { rules, id });
  };
  const start = () => {
    const may = (id: FeatureId) => unlocked(id, getEntitlements());
    // A phone with an older app would show classic hints: then the classic game for everyone.
    const rules = outdated(room.members).length ? CLASSIC_FTD : allowedFtd(setup.rules, may);
    // The classic game keeps the shape it always had (no rules in the shared state).
    const custom = JSON.stringify(rules) !== JSON.stringify(CLASSIC_FTD);
    onStart({
      seats: players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, color: p.color })),
      game: newGame(players.length, Math.max(0, players.findIndex((p) => p.id === dealerId)), undefined, custom ? rules : undefined),
      deckId: deck?.id,
      tableId: table?.id,
    });
  };
  return (
    <div className="bd">
      <div className="bd-head">
        <span className="kicker">{t('Two phones')}</span>
        <h2 className="bd-title">{t('Who’s the dealer?')}</h2>
        {!known && (
          <p className="lead">{t('This phone lies in the middle as the table. The second phone is the deck: it always goes to the dealer, who peeks at the card on it.')}</p>
        )}
      </div>

      <div className={`ftd-deck-status${decks.length ? ' on' : ''}`}>
        <span className="ftd-deck-status-icon">
          <Glyph name={decks.length ? 'cards' : 'phone'} />
        </span>
        <span>{deck ? t('Deck phone: {name}', { name: deck.name }) : t('Connect a second phone to this room. It becomes the deck.')}</span>
      </div>
      {guests.length > 0 && (
        <div className="ftd-deck-pick" role="radiogroup" aria-label={t('Which phone is the deck?')}>
          {online.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={m.id === deck?.id}
              className={`chip${m.id === deck?.id ? ' active' : ''}`}
              // The same tap feedback as the dealer chips below: felt at once.
              onPointerDown={() => {
                if (m.id === deck?.id) return;
                sfx.pop();
                buzz();
                setDeckPick(m.id);
              }}
              onClick={() => setDeckPick(m.id)}
            >
              {m.host ? t('This phone') : t('{name}’s phone', { name: m.name })}
            </button>
          ))}
        </div>
      )}

      <div className="pick-grid">
        {players.map((p) => (
          <Tap
            key={p.id}
            className={`pick-chip${p.id === dealerId ? ' selected' : ''}${p.online ? '' : ' offline'}`}
            style={{ '--chip': p.color } as CSSProperties}
            onClick={() => setDealerId(p.id)}
          >
            <span className="pick-chip-avatar"><Avatar name={p.name} color={p.color} photo={p.photo} /></span>
            <span className="pick-chip-name">{p.name}</span>
            {/* The same word in German for this game. */}
            {p.id === dealerId && <span className="pick-chip-badge">Dealer</span>}
          </Tap>
        ))}
      </div>
      <button type="button" className="text-btn random-btn" onClick={() => setDealerId(pick(players).id)}>
        {t('Random dealer')}
      </button>

      <RulesPanel rules={setup.rules} presetId={setup.id} onChange={changeRules} />
      {/* Shown only when it holds the game up: an older app still plays, it just can't be the deck. */}
      {!decks.length && <OldApps members={online.filter((m) => !m.host)} />}
      <OldPhones members={room.members} custom={JSON.stringify(allowedFtd(setup.rules, (id) => unlocked(id, getEntitlements()))) !== JSON.stringify(CLASSIC_FTD)} />

      <div className="sticky-action">
        <BigButton
          size="xl"
          disabled={players.length < 2 || !decks.length}
          onClick={start}
        >
          {!decks.length ? t('Waiting for the deck phone…') : t('Let’s go')}
        </BigButton>
      </div>
    </div>
  );
}

function WaitForTable({ host, deck }: { host?: string; deck?: string }) {
  return (
    <div className="bd">
      <div className="connecting">
        <div className="connecting-emoji">🃏</div>
        <h2 className="bd-title">{deck ? t('{name} has the deck', { name: deck }) : t('You’re the deck')}</h2>
        <p className="lead">{deck ? t('This phone just watches this game.') : host ? t('Waiting for {name} to start the game…', { name: host }) : t('Waiting for the table…')}</p>
      </div>
    </div>
  );
}

/* ---------------- Host: the table in the middle ---------------- */

function Handover({ session, children }: { session: Session; children?: React.ReactNode }) {
  const photoOf = usePhotoOf();
  const g = session.game;
  const r = rulesOf(g);
  const from = session.seats[g.handover!.dealer];
  const sips = g.handover!.sips;
  const survivors = g.lives ? session.seats.filter((_, i) => g.lives![i] > 0) : [];
  // Survival: nothing is saved up, the deck just moves on; at the end, who is still in wins.
  if (r.mode === 'survival') {
    return (
      <div className="bd ftd-handover">
        <div className="bd-head center">
          <span className="kicker">{g.over ? t('Game over') : t('Dealer change')}</span>
          <span className="bd-avatar xl" style={{ background: from.color }}>
            <Avatar name={from.name} color={from.color} photo={photoOf(from.id)} />
          </span>
          <h2 className="bd-title big">
            {g.over ? (survivors.length === 1 ? t('{name} survives', { name: survivors[0].name }) : t('Deck’s empty')) : t('{name} passes the deck', { name: from.name })}
          </h2>
        </div>
        {children}
      </div>
    );
  }
  const points = r.scoring === 'points';
  const title = r.mode === 'reverse' ? (sips ? t('{name} hands out', { name: from.name }) : t('{name} has nothing to hand out', { name: from.name })) : sips ? (points ? t('{name} takes the points', { name: from.name }) : t('{name} drinks up', { name: from.name })) : t('{name} gets away', { name: from.name });
  const unit = points ? (sips === 1 ? t('point') : t('points')) : sips === 1 ? t('sip') : t('sips');
  return (
    <div className="bd ftd-handover">
      <div className="bd-head center">
        <span className="kicker">{g.over ? t('Deck’s empty') : t('Dealer change')}</span>
        <span className="bd-avatar xl" style={{ background: from.color }}>
          <Avatar name={from.name} color={from.color} photo={photoOf(from.id)} />
        </span>
        <h2 className="bd-title big">{title}</h2>
        <div className={`ftd-sips${sips ? '' : ' none'}`}>
          <span className="ftd-sips-num">{sips}</span>
          <span className="ftd-sips-label">{unit}</span>
        </div>
        <p className="lead">
          {r.mode === 'reverse'
            ? sips
              ? t('The pot from this round as dealer: share it out among the others as you like.')
              : t('Nobody missed this round. The pot is empty.')
            : points
              ? sips
                ? t('All the points from this round as dealer.')
                : t('Not a single point this round. Lucky.')
              : sips
                ? t('All the sips from this round as dealer, at once.')
                : t('Not a single sip this round. Lucky.')}
        </p>
      </div>
      {children}
    </div>
  );
}

function TableView({ session, onAgain }: { session: Session; onAgain?: () => void }) {
  const photoOf = usePhotoOf();
  const known = useApp().knows('fuck-the-dealer');
  const g = session.game;
  const seats = session.seats;
  const [flight, setFlight] = useState<{ value: number; from: DOMRect; key: number } | null>(null);
  const slot = useRef<HTMLDivElement>(null);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const r = g.result;
  const out = 52 - g.deck.length;
  // A new result came in from the deck phone: show it, then fly it onto its pile.
  const resultKey = r ? `${out}-${r.card.value}${r.card.suit}` : null;
  // The result that has landed on its pile (one already there when this phone came in counts).
  // Per result, not a flag set after the fact: the first frame of a new result already keeps the
  // card off its pile and the count where it was.
  const [landedKey, setLandedKey] = useState(resultKey);
  const landed = !r || landedKey === resultKey;
  useEffect(() => {
    window.clearTimeout(timer.current);
    if (!r || landedKey === resultKey) return;
    timer.current = window.setTimeout(() => {
      if (r.outcome === 'first') celebrate();
      else if (r.outcome === 'second') {
        sfx.pop();
        buzz([30, 40, 30]);
      } else sfx.boo();
      timer.current = window.setTimeout(() => {
        const from = slot.current?.getBoundingClientRect();
        if (from) setFlight({ value: r.card.value, from, key: out });
        setLandedKey(resultKey);
      }, LAND_MS - 450);
    }, 450);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultKey]);

  if (g.handover) {
    const dealer = seats[g.dealer];
    return (
      <Handover session={session}>
        {g.over ? (
          <>
            <Finished game="fuck-the-dealer" end />
            <Tally session={session} />
            <EndActions again={onAgain} />
          </>
        ) : (
          <div className="ftd-next-dealer">
            <span className="kicker">{t('New dealer')}</span>
            <span className="bd-player">
              <span className="bd-avatar sm" style={{ background: dealer.color }}>
                <Avatar name={dealer.name} color={dealer.color} photo={photoOf(dealer.id)} />
              </span>
              <span className="bd-player-name">{dealer.name}</span>
            </span>
            <p className="lead center">{t('Pass the deck phone to {name}.', { name: dealer.name })}</p>
          </div>
        )}
      </Handover>
    );
  }

  const dealer = seats[g.dealer];
  const guesser = seats[g.guesser];
  const dir = g.firstGuess != null && g.deck.length ? direction(g.firstGuess, g.deck[0].value, rulesOf(g).order) : null;
  const shown: Card | undefined = r && !landed ? r.card : g.deck[0];

  return (
    <div className="ftd ftd-tablephone fill">
      <div className="kc-status">
        <div className="bd-player">
          <span className="bd-avatar" style={{ background: dealer.color }}>
            <Avatar name={dealer.name} color={dealer.color} photo={photoOf(dealer.id)} />
          </span>
          <span className="bd-player-text">
            <span className="bd-player-name">{dealer.name}</span>
            <span className="bd-player-sub">
              {rulesOf(g) === CLASSIC_FTD || !g.rules
                ? g.saved === 1
                  ? t('Dealer: 1 sip so far')
                  : t('Dealer: {n} sips so far', { n: g.saved })
                : g.rules.mode === 'survival'
                  ? t('Dealer')
                  : g.rules.mode === 'reverse'
                    ? t('Dealer: pot {n}', { n: g.saved })
                    : t('Dealer: {amount} so far', { amount: amount(g.saved, g.rules.scoring) })}
            </span>
          </span>
        </div>
        <DeckCount left={g.deck.length + (r && !landed ? 1 : 0)} />
      </div>

      <Table g={g} hide={r && !landed ? r.card : null} flight={flight} />

      <div className="ftd-turn">
        <div ref={slot} className={`ftd-deck${g.deck.length > 1 || (r && !landed) ? ' stacked' : ''}`}>
          {shown ? <PlayingCard key={r && !landed ? out - 1 : out} card={shown} faceUp={!!r && !landed} size="lg" /> : <span className="ftd-deck-empty" />}
        </div>
        {/* The result takes the question's place, so the table never has to scroll. */}
        {r ? (
          <Verdict g={g} result={r} dealer={dealer.name} guesser={seats[g.guesser].name} lastOfThree={movesOn(g)} />
        ) : (
          <div className="ftd-ask">
            <span className="ftd-guesser">
              <span className="bd-avatar xs" style={{ background: guesser.color }}>
                <Avatar name={guesser.name} color={guesser.color} photo={photoOf(guesser.id)} />
              </span>
              <span className="ftd-guesser-name">{guesser.name}</span>
            </span>
            <h2 className={`ftd-question${dir ? ' hint' : ''}`}>
              {dir === 'higher' ? t('It’s higher') : dir === 'lower' ? t('It’s lower') : t('Which card?')}
            </h2>
            <p className="ftd-ask-sub">
              {g.firstGuess != null
                ? t('First guess: {rank}. Last try', { rank: rankLabel(g.firstGuess) })
                : !known
                  ? t('{name} has the deck and types in the guess.', { name: dealer.name })
                  : null}
            </p>
            <Misses n={g.misses} of={rulesOf(g).misses} reverse={rulesOf(g).mode === 'reverse'} />
            {g.lives && <Lives session={session} />}
          </div>
        )}
      </div>
    </div>
  );
}

function Tally({ session }: { session: Session }) {
  const photoOf = usePhotoOf();
  const r = rulesOf(session.game);
  // Reverse: the dealers handed out, nobody's own tally grew. Survival: the lives show who's in.
  if (r.mode === 'reverse') return null;
  if (r.mode === 'survival') return <Lives session={session} />;
  return (
    <section className="panel">
      <h3 className="section-title">{r.scoring === 'points' ? t('Points as dealer') : t('Drunk as dealer')}</h3>
      <div className="ftd-tally">
        {session.seats
          .map((p, i) => ({ p, n: session.game.drank[i] }))
          // Points: the fewest win, so they come first; sips: the most drunk first, as always.
          .sort((a, b) => (r.scoring === 'points' ? a.n - b.n : b.n - a.n))
          .map(({ p, n }) => (
            <div key={p.id} className="ftd-tally-row">
              <span className="bd-avatar xs" style={{ background: p.color }}>
                <Avatar name={p.name} color={p.color} photo={photoOf(p.id)} />
              </span>
              <span className="ftd-tally-name">{p.name}</span>
              <span className="ftd-tally-num">{amount(n, r.scoring)}</span>
            </div>
          ))}
      </div>
    </section>
  );
}

/* ---------------- Second phone: the deck, in the dealer's hand ---------------- */

function DeckView({ session, act, onAgain }: { session: Session; act: (a: Act) => void; onAgain?: () => void }) {
  const known = useApp().knows('fuck-the-dealer');
  const [peek, setPeek] = useState(false);
  const g = session.game;
  const seats = session.seats;
  const dealer = seats[g.dealer];
  const r = g.result;
  const out = 52 - g.deck.length;

  // Feel it in the hand when a guess is settled.
  const outcome = r?.outcome;
  useEffect(() => {
    if (outcome === 'first') buzz([40, 30, 40, 30, 80]);
    else if (outcome) buzz(30);
  }, [outcome, out]);

  if (g.handover) {
    return (
      <Handover session={session}>
        {g.over ? (
          <>
            <Finished game="fuck-the-dealer" end />
            <p className="lead center">{t('Game over. The table shows who drank what.')}</p>
            <EndActions again={onAgain} />
          </>
        ) : (
          <div className="sticky-action">
            <p className="ftd-pass">{t('Pass this phone to {name}.', { name: dealer.name })}</p>
            <BigButton size="xl" onClick={() => act({ t: 'take', at: stamp(g) })}>
              {t('{name} takes the deck', { name: dealer.name })}
            </BigButton>
          </div>
        )}
      </Handover>
    );
  }

  const guesser = seats[g.guesser];
  const dir = g.firstGuess != null && g.deck.length ? direction(g.firstGuess, g.deck[0].value, rulesOf(g).order) : null;
  const card = r ? r.card : g.deck[0];
  const lastOfThree = movesOn(g);
  // The deck is empty, or Survival has one player (or none) left: the next tap ends the game.
  const ending = !g.deck.length || (!!g.lives && g.lives.filter((n) => n > 0).length <= 1);

  return (
    <div className="ftd ftd-deckphone fill">
      <div className="ftd-deckphone-head">
        <span className="kicker">{t('Deck: {name} deals', { name: dealer.name })}</span>
        <span className="ftd-deckphone-ask">
          {r ? null : dir ? (
            <span className="ftd-question hint">{dir === 'higher' ? t('It’s higher') : t('It’s lower')}</span>
          ) : (
            <NextName text={t('Ask {name}: Which card?')} name={guesser.name} />
          )}
        </span>
      </div>

      <div
        className={`ftd-deck big${g.deck.length > 1 ? ' stacked' : ''}`}
        onPointerDown={() => !r && setPeek(true)}
        onPointerUp={() => setPeek(false)}
        onPointerLeave={() => setPeek(false)}
        onPointerCancel={() => setPeek(false)}
        onContextMenu={(e) => e.preventDefault()}
      >
        {card ? <PlayingCard key={r ? out - 1 : out} card={card} faceUp={peek || !!r} size="xl" /> : <span className="ftd-deck-empty" />}
        {!known && <span className={`ftd-peek-hint${r ? ' off' : ''}`}>{t('Hold to peek, don’t let anyone see')}</span>}
      </div>

      {/* Below the deck, in a room of one height whatever shows there (the values to tap, or what
          it was and the next button), so the deck above never moves. */}
      <div className="ftd-deckphone-low">
      {!r ? (
        <>
          <p className="ftd-ask-sub center">
            {g.firstGuess != null
              ? t('First guess: {rank}. Last try', { rank: rankLabel(g.firstGuess) })
              : !known
                ? t('Tap the value {name} says.', { name: guesser.name })
                : null}
          </p>
          <div className="ftd-pad">
            {rulesOf(g).order.map((v) => (
              <button
                key={v}
                type="button"
                className={`ftd-rank${v === g.firstGuess ? ' crossed' : ''}${possible(g, v) ? '' : ' unlikely'}`}
                // Whatever the guesser says can be entered (a wrong-side second guess is a miss);
                // values that can't be the card are only dimmed.
                disabled={v === g.firstGuess}
                onClick={() => {
                  sfx.tick();
                  buzz(15);
                  setPeek(false);
                  act({ t: 'guess', value: v, at: stamp(g) });
                }}
              >
                {rankLabel(v)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <Verdict g={g} result={r} dealer={dealer.name} guesser={guesser.name} lastOfThree={lastOfThree} />
          <div className="ftd-deckphone-next">
            <BigButton size="xl" variant={lastOfThree || ending ? 'primary' : 'light'} onClick={() => act({ t: 'next', at: stamp(g) })}>
              {ending ? (
                t('Finish game')
              ) : lastOfThree ? (
                t('Pass the deck →')
              ) : (
                <NextName text={t('Next: {name} →')} name={seats[nextGuesser(g.guesser, g.dealer, seats.length, outOf(g))].name} />
              )}
            </BigButton>
          </div>
        </>
      )}
      </div>
    </div>
  );
}

/** The last result moved the deck on (misses in a row; in reverse, right guesses in a row). */
function movesOn(g: Game) {
  const r = rulesOf(g);
  if (!g.result) return false;
  return (r.mode === 'reverse' ? g.result.outcome !== 'miss' : g.result.outcome === 'miss') && g.misses >= r.misses;
}

function Verdict({ g, result, dealer, guesser, lastOfThree }: { g: Game; result: NonNullable<Game['result']>; dealer: string; guesser: string; lastOfThree: boolean }) {
  const card = cardName(result.card);
  const r = rulesOf(g);
  const right = result.outcome !== 'miss';
  const gets = (n: number) => (r.scoring === 'points' ? t('{name} gets {amount}.', { name: dealer, amount: amount(n, 'points') }) : r === CLASSIC_FTD ? (n === 6 ? t('{name} gets 6 sips.', { name: dealer }) : t('{name} gets 3 sips.', { name: dealer })) : t('{name} gets {amount}.', { name: dealer, amount: amount(n, 'sips') }));
  const sub =
    r.mode === 'reverse'
      ? right
        ? lastOfThree
          ? t('Right guesses in a row: the deck moves on.')
          : t('Nothing for the pot.')
        : t('One more in {name}’s pot.', { name: dealer })
      : r.mode === 'survival'
        ? right
          ? t('Safe.')
          : t('{name} loses a life.', { name: guesser })
        : right
          ? gets(result.sips)
          : lastOfThree
            ? r.misses === 3
              ? t('Third miss in a row: the deck moves on.')
              : t('Misses in a row: the deck moves on.')
            : r.scoring === 'points'
              ? t('No points.')
              : t('Nobody drinks.');
  const house = right ? r.onRight : r.onWrong;
  const [tone, icon, title]: [string, GlyphName, string] =
    result.outcome === 'first' ? ['correct', 'target', t('Bullseye')] : result.outcome === 'second' ? ['same', 'check', t('Got it')] : ['wrong', 'wrong', t('Missed')];
  return (
    <div className={`bd-result ${tone}`}>
      <span className="bd-result-emoji">
        <Glyph name={icon} />
      </span>
      <span className="bd-result-text">
        <span className="bd-result-title">{title}</span>
        <span className="bd-result-sub">{sub}</span>
        {house && <span className="bd-result-sub ftd-house">{typed(house)}</span>}
        <span className="bd-result-card">{t('It was {card}', { card })}</span>
      </span>
    </div>
  );
}

/** Misses in a row (reverse: right guesses), out of how many move the deck on (3 in the classic game). */
function Misses({ n, of, reverse }: { n: number; of: number; reverse: boolean }) {
  return (
    <span className="ftd-misses" aria-label={reverse ? t('{n} of {of} right guesses in a row', { n, of }) : of === 3 ? t('{n} of 3 misses in a row', { n }) : t('{n} of {of} misses in a row', { n, of })}>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={i < n ? 'on' : ''} />
      ))}
      <span className="ftd-misses-label">{reverse ? t('right in a row') : t('misses in a row')}</span>
    </span>
  );
}

/** Survival: everyone's lives (who is out is crossed). */
function Lives({ session }: { session: Session }) {
  return (
    <section className="panel ftd-lives">
      <h3 className="section-title">{t('Lives')}</h3>
      <div className="ftd-tally">
        {session.seats.map((p, i) => {
          const n = lives(session.game, i);
          return (
            <div key={p.id} className={`ftd-tally-row${n ? '' : ' out'}`}>
              <span className="ftd-tally-name">{p.name}</span>
              <span className="ftd-tally-num" aria-label={t('{n} lives', { n })}>
                {n ? '♥'.repeat(n) : t('Out')}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** A small number from a card, stable across renders, so every card keeps its messy spot on its pile. */
function wobble(card: Card, salt: number) {
  const h = Math.imul(card.value * 97 + SUITS.indexOf(card.suit) * 31 + salt * 7919, 2654435761) >>> 0;
  return (h % 1000) / 1000 - 0.5;
}

/**
 * The middle of the table: one pile per value from 2 to Ace, a little messy like real cards.
 * Once all four of a value are out, the pile is turned over.
 */
function Table({ g, hide, flight }: { g: Game; hide: Card | null; flight: { value: number; from: DOMRect; key: number } | null }) {
  const piles = useRef<Record<number, HTMLDivElement | null>>({});
  // The card flies from the deck onto its pile (measured, then animated back from where it came).
  useLayoutEffect(() => {
    if (!flight || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const top = piles.current[flight.value]?.querySelector<HTMLElement>('.ftd-card:last-of-type');
    if (!top) return;
    const to = top.getBoundingClientRect();
    const dx = flight.from.left + flight.from.width / 2 - (to.left + to.width / 2);
    const dy = flight.from.top + flight.from.height / 2 - (to.top + to.height / 2);
    top.animate([{ translate: `${dx}px ${dy}px`, scale: `${flight.from.width / to.width}`, zIndex: 5 }, { translate: '0 0', scale: '1', zIndex: 5 }], {
      duration: 520,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    });
  }, [flight]);

  // Three rows (2–6, 7–10, J–A) so the cards can be big.
  const rows = [VALUES.slice(0, 5), VALUES.slice(5, 9), VALUES.slice(9)];
  return (
    <div className="ftd-table">
      {rows.map((row, r) => (
        <div key={r} className="ftd-row">
          {row.map((v) => {
        const pile = g.piles[v - 2].filter((c) => c !== hide);
        const full = pile.length === 4;
        return (
          <div key={v} className="ftd-pile" ref={(el) => void (piles.current[v] = el)}>
            <div className="ftd-pile-cards">
              {pile.length === 0 && <span className="ftd-pile-empty">{rankLabel(v)}</span>}
              {pile.map((c, j) => (
                <span
                  key={`${c.value}${c.suit}`}
                  className={`ftd-card ${full && j === 3 ? 'back' : cardColor(c)}`}
                  style={
                    {
                      '--rot': `${wobble(c, 1) * 16}deg`,
                      '--dx': `${wobble(c, 2) * 8 - j * 1.5}%`,
                      '--dy': `${wobble(c, 3) * 6 - j * 4}%`,
                    } as CSSProperties
                  }
                >
                  {!(full && j === 3) && (
                    <>
                      <span className="ftd-card-rank">{rankLabel(c.value)}</span>
                      <Suit suit={c.suit} className="ftd-card-suit" />
                    </>
                  )}
                </span>
              ))}
            </div>
            <span className="ftd-pile-count" aria-label={t('{n} of 4 out', { n: pile.length })}>
              {[0, 1, 2, 3].map((k) => (
                <i key={k} className={k < pile.length ? 'on' : ''} />
              ))}
            </span>
          </div>
        );
          })}
        </div>
      ))}
    </div>
  );
}
