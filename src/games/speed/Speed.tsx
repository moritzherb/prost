import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useHeld } from '../../lib/hold';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import { SortButton } from '../../components/HandFan';
import { CardFace } from '../../components/PlayingCard';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { useCrewButton } from '../../lib/turn';
import { SUITS, type Card } from '../../lib/cards';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { shake } from '../../lib/cardFly';
import { load, save } from '../../lib/storage';
import { useRoom } from '../../net/RoomProvider';
import { useChanged, useQueuedSend, useResync } from '../../net/sync';
import { savedFor } from '../../net/saved';
import { useApp } from '../../state/AppState';
import { CLASSIC_SPEED, draw, limitOf, markReady, newGame, newSpit, overDrawn, play, putBack, sortHand, stuck, targetFor, turnOver, type Game, type SpeedRules, type Who } from './logic';
import { addDuel, allowedSpeed, cleanSeries, cleanSpeed, duelSeats, isClassic, newSeries, seriesWinner, type Series } from './premium';
import RulesPanel, { cleanSetup, modeText } from './RulesPanel';
import { OldApps, OldPhones, useMay, useStored } from '../../premium/RulesBits';
import { unlocked } from '../../premium/catalog';
import { getEntitlements } from '../../premium/store';
import { outdated, ROOM_CAPS } from '../../net/protocol';
import Finished from '../../components/Finished';
import Avatar from '../../components/Avatar';
import { usePhotoOf } from '../../net/photos';
import { BLANK, canSeal, isBlank } from '../../net/table';

/* ---------------- Messages between phones ---------------- */

interface Seat {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

/** The whole match as the host keeps it. Each phone gets it masked (`maskMatch`): its own hand only. */
export interface Match {
  game: Game;
  seats: [Seat, Seat];
  /** 3-2-1 while the middle cards are about to be turned over. */
  count: number;
  /** Per player, the number of their latest move the host has taken in (so a phone can tell its own move is in). */
  acks?: Record<string, number>;
  /** Nobody can play, as the host sees it (a phone can't tell from its own masked view). */
  stuck?: boolean;
  /** Premium: a match over several games (best of 3/5, Team Relay): the wins before this game. */
  series?: Series;
  /** Team Relay: the two teams; `seats` are the duel in play. */
  teams?: [Seat[], Seat[]];
}

const CAP = ROOM_CAPS.speed;
/** Spit rules: a phone from before them would play the game wrongly, so they need this. */
const SPIT_CAP = ROOM_CAPS.spit;

/**
 * The game for the room: Premium checked now (Speed's rules for every phone with this version;
 * with an older app in the room, the classic duel).
 */
function dealWith(rules: SpeedRules, members: { caps?: string[]; name: string }[], spit = false) {
  // Spit is free; with an older app in the room, the classic duel.
  if (spit && !outdated(members, SPIT_CAP).length) return { game: newSpit(), rules: CLASSIC_SPEED };
  const r = spit || outdated(members, CAP).length ? CLASSIC_SPEED : rules;
  return { game: newGame(undefined, r), rules: r };
}

/** A match as a host sent it: the rules and the series checked again (it can carry anything). */
function checked(m: Match | null): Match | null {
  if (!m) return m;
  const { rules, ...game } = m.game;
  const series = cleanSeries(m.series);
  return { ...m, game: rules ? { ...game, rules: cleanSpeed(rules) } : game, series: series ?? undefined };
}

type Act = { t: 'ready' } | { t: 'draw' } | { t: 'back' } | { t: 'sort' } | { t: 'play'; card: Card };

type Msg = { g: 'sp'; type: 'state'; match: Match | null } | { g: 'sp'; type: 'act'; act: Act; n?: number } | { g: 'sp'; type: 'sync' };

const isMsg = (d: unknown): d is Msg => typeof d === 'object' && d !== null && (d as Msg).g === 'sp';

const STORE_KEY = 'speed:match';
const COUNT_MS = 650;
/** Three cards tapped that don't fit within this long (ms)… */
const SPAM_MISSES = 3;
const SPAM_WINDOW = 1200;
/** …and the hand stays locked this long (ms). */
const SPAM_LOCK = 1500;

const blanks = (cards: Card[]) => cards.map(() => BLANK);

/**
 * What phone `id` is sent of the match: its own hand; of the face-down piles and side stacks only
 * how many cards they hold; the other player's hand only as backs (Spit's face-up cards too, which
 * the screen shows only as backs anyway).
 */
export function maskMatch(m: Match | null, id: string): Match | null {
  if (!m) return m;
  const me = m.seats.findIndex((s) => s.id === id);
  const g = m.game;
  const sides = g.sides.map((side, w) => ({ pile: blanks(side.pile), hand: w === me ? side.hand : blanks(side.hand) })) as Game['sides'];
  return { ...m, stuck: stuck(g), game: { ...g, sides, stacks: [blanks(g.stacks[0]), blanks(g.stacks[1])] } };
}

/**
 * A guest's own move, shown at once before the host has it in: only what it can know. A card drawn
 * (or Spit's refill) comes from a face-down pile it was never sent, so that waits for the host.
 */
function optimistic(m: Match, fromId: string, act: Act): Match {
  if (act.t === 'draw') return m;
  const next = apply(m, fromId, act);
  const sides = next.game.sides.map((side, w) => (m.seats[w].id === fromId ? { ...side, hand: side.hand.filter((c) => !isBlank(c)) } : side)) as Game['sides'];
  return { ...next, game: { ...next.game, sides } };
}

export function apply(m: Match, fromId: string, act: Act): Match {
  const who = m.seats.findIndex((s) => s.id === fromId);
  // No move in it: a damaged message.
  if (who < 0 || !act) return m;
  const w = who as Who;
  const g = m.game;
  let next = g;
  if (act.t === 'ready') next = markReady(g, w);
  if (act.t === 'draw') next = draw(g, w);
  if (act.t === 'back') next = putBack(g, w);
  if (act.t === 'sort') next = sortHand(g, w);
  if (act.t === 'play') {
    // By card, not position: the hand may have grown while the move was on its way.
    const i = g.sides[w].hand.findIndex((c) => c.value === act.card?.value && c.suit === act.card.suit);
    if (i >= 0) next = play(g, w, i);
  }
  return next === g ? m : { ...m, game: next, count: next.phase === 'count' && g.phase !== 'count' ? 3 : m.count };
}

/**
 * Host phone: owns the match, applies both players' moves in the order they arrive and sends
 * everyone the new state. It also runs the 3-2-1 whenever nobody can play.
 */
function useSpeed() {
  const room = useRoom();
  const isHost = room.role === 'host';
  const myId = room.myId ?? '';
  const { onGame, sendTo, sendToHost, members, code } = room;
  const [hostMatch, setHostMatch] = useState<Match | null>(() => savedFor<Match>(STORE_KEY, 'match', isHost, code));
  const [guestMatch, setGuestMatch] = useState<Match | null>(null);
  // Already read above when the room code is known; otherwise once it is.
  const restored = useRef(isHost && !!code);

  useEffect(() => {
    if (!isHost || !code || restored.current) return;
    restored.current = true;
    const saved = load<{ code: string; match: Match } | null>(STORE_KEY, null);
    if (saved?.code === code) setHostMatch(saved.match);
  }, [isHost, code]);

  useEffect(() => {
    if (isHost && code && restored.current) save(STORE_KEY, hostMatch ? { code, match: hostMatch } : null);
  }, [isHost, code, hostMatch]);

  // A move made while the connection is down goes out once it's back.
  const queued = useQueuedSend(sendToHost);
  // A guest's own moves show at once (Speed is a race: no waiting for the host's answer); the host's
  // state takes over again once it has the move in (or after a while, if the move got lost).
  const moves = useRef({ n: 0, at: 0 });
  const act = useCallback(
    (a: Act) => {
      if (isHost) {
        setHostMatch((m) => (m ? apply(m, myId, a) : m));
        return;
      }
      const n = ++moves.current.n;
      moves.current.at = Date.now();
      setGuestMatch((m) => (m ? optimistic(m, myId, a) : m));
      queued({ g: 'sp', type: 'act', act: a, n } satisfies Msg);
    },
    [isHost, myId, queued],
  );

  // Host: hear the guests (and note which of their moves are in).
  useEffect(() => {
    if (!isHost) return;
    return onGame((data, fromId) => {
      if (!isMsg(data) || !fromId) return;
      if (data.type === 'act')
        setHostMatch((m) => {
          if (!m) return m;
          const next = apply(m, fromId, data.act);
          const had = m.acks?.[fromId] ?? 0;
          return data.n && data.n > had ? { ...next, acks: { ...m.acks, [fromId]: data.n } } : next;
        });
    });
  }, [isHost, onGame]);

  // Host: everyone gets the new state.
  useEffect(() => {
    if (!isHost) return;
    for (const m of members) if (m.id !== myId && m.online) sendTo(m.id, { g: 'sp', type: 'state', match: maskMatch(hostMatch, m.id) } satisfies Msg);
  }, [isHost, hostMatch, members, myId, sendTo]);

  // Host: the 3-2-1.
  // Shot-o-Clock over the game holds the 3-2-1 too (lib/hold.ts).
  const held = useHeld();
  const counting = isHost && hostMatch?.game.phase === 'count' && !held;
  useEffect(() => {
    if (!counting) return;
    const id = window.setInterval(() => {
      setHostMatch((m) => {
        if (!m || m.game.phase !== 'count') return m;
        return m.count > 1 ? { ...m, count: m.count - 1 } : { ...m, game: turnOver(m.game), count: 0 };
      });
    }, COUNT_MS);
    return () => window.clearInterval(id);
  }, [counting]);

  // Host: nobody can play – show it for a moment, then count down to two new middle cards.
  const isStuck = isHost && !!hostMatch && stuck(hostMatch.game) && !held;
  useEffect(() => {
    if (!isStuck) return;
    const id = window.setTimeout(
      () => setHostMatch((m) => (m && stuck(m.game) ? { ...m, game: { ...m.game, phase: 'count' }, count: 3 } : m)),
      1700,
    );
    return () => window.clearTimeout(id);
  }, [isStuck]);

  // Guest: receive the state, and ask again whenever an update could have been missed.
  const take = useChanged(setGuestMatch);
  useEffect(() => {
    if (isHost) return;
    return onGame((data) => {
      if (!isMsg(data) || data.type !== 'state') return;
      // Still without this phone's latest move: keep showing it, for up to 2 s.
      const behind = data.match && (data.match.acks?.[myId] ?? 0) < moves.current.n && Date.now() - moves.current.at < 2000;
      if (!behind) take(checked(data.match));
    });
  }, [isHost, onGame, take, myId]);
  const ask = useCallback(() => sendToHost({ g: 'sp', type: 'sync' } satisfies Msg), [sendToHost]);
  useResync(!isHost, ask);

  // Host: answer a sync.
  useEffect(() => {
    if (!isHost) return;
    return onGame((data, fromId) => {
      if (isMsg(data) && data.type === 'sync' && fromId) sendTo(fromId, { g: 'sp', type: 'state', match: maskMatch(hostMatch, fromId) } satisfies Msg);
    });
  }, [isHost, onGame, sendTo, hostMatch]);

  return { room, isHost, myId, match: isHost ? hostMatch : guestMatch, act, setHostMatch };
}

/* ---------------- Screen ---------------- */

export default function Speed() {
  const { room, isHost, myId, match, act, setHostMatch } = useSpeed();
  const known = useApp().knows('speed');
  // Everyone in the room: a phone that's locked for a moment still plays.
  const people = room.members;
  // Setting up: new players join the room (its code is in the crew sheet).
  useCrewButton(!match && isHost ? 'room' : null);
  const [picked, setPicked] = useState<string[]>([]);
  const [setup, setSetup] = useStored('speed:setup', cleanSetup);
  const may = useMay();
  // Tapping away at cards that don't fit (hoping one will the moment it can): three misses in
  // quick succession and your hand locks for a moment.
  const misses = useRef<number[]>([]);
  const [lockedUntil, setLockedUntil] = useState(0);
  useEffect(() => {
    if (!lockedUntil) return;
    const id = window.setTimeout(() => setLockedUntil(0), Math.max(0, lockedUntil - Date.now()));
    return () => window.clearTimeout(id);
  }, [lockedUntil]);

  // Confetti for the winner (and whoever's watching), not for the one who lost.
  const winner = match?.game.winner;
  const winnerId = winner != null ? match?.seats[winner].id : null;
  const lost = winnerId != null && winnerId !== myId && match?.seats.some((x) => x.id === myId);
  useEffect(() => {
    if (winnerId == null) return;
    if (lost) {
      sfx.boo();
      buzz([80, 60, 200]);
    } else celebrate();
  }, [winnerId, lost]);

  // Count sounds on every phone.
  const count = match?.game.phase === 'count' ? match.count : 0;
  useEffect(() => {
    if (count > 0) {
      sfx.tick();
      buzz(15);
    }
  }, [count]);

  /* ---------- Lobby ---------- */
  if (!match) {
    if (!isHost) {
      const host = room.members.find((m) => m.host);
      return (
        <div className="bd">
          <div className="connecting">
            <div className="connecting-emoji">⚡</div>
            <h2 className="bd-title">{t('Speed')}</h2>
            <p className="lead">{host ? t('Waiting for {name} to deal…', { name: host.name }) : t('Waiting for the host to deal…')}</p>
          </div>
        </div>
      );
    }
    // Two play; whoever else is in the room watches the table. Default: the first two phones.
    // Team Relay: everyone picked plays, in two teams (picked 1st, 3rd… and 2nd, 4th…).
    const rules = allowedSpeed(setup.rules, may);
    const relay = !setup.spit && rules.mode === 'relay' && !outdated(people, CAP).length;
    // Only phones whose hand can reach them sealed (an older app watches).
    const able = people.filter(canSeal);
    const chosen = (picked.length ? picked : able.slice(0, relay ? able.length : 2).map((m) => m.id)).filter((id) => able.some((m) => m.id === id));
    const toggle = (id: string) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : relay ? [...chosen, id] : [...chosen, id].slice(-2));
    const seats = chosen.map((id) => people.find((m) => m.id === id)!).map((m) => ({ id: m.id, name: m.name, avatar: m.avatar, color: m.color }));
    const teams: [Seat[], Seat[]] = [seats.filter((_, i) => i % 2 === 0), seats.filter((_, i) => i % 2 === 1)];
    const deal = () => {
      // Premium checked again as the cards are dealt.
      const { game, rules: r } = dealWith(allowedSpeed(setup.rules, (id) => unlocked(id, getEntitlements())), people, setup.spit);
      const series = game.spit ? undefined : (newSeries(r) ?? undefined);
      if (r.mode === 'relay' && teams[1].length) return setHostMatch({ game, seats: duelSeats(teams, 0), count: 0, series, teams });
      setHostMatch({ game, seats: [seats[0], seats[1]], count: 0, series });
    };
    return (
      <div className="bd">
        <div className="bd-head">
          <span className="kicker">{t('A duel for two')}</span>
          <h2 className="bd-title big">{t('Speed')}</h2>
          {!known && <p className="lead">{t('Both play at the same time, each on their own phone. Get rid of all your cards first.')}</p>}
        </div>
        <h3 className="section-title">{t('Who plays?')}</h3>
        <div className="pick-grid">
          {people.map((m) => (
            <Tap
              key={m.id}
              className={`pick-chip${chosen.includes(m.id) ? ' selected' : ''}${m.online && canSeal(m) ? '' : ' offline'}`}
              style={{ '--chip': m.color } as CSSProperties}
              onClick={() => canSeal(m) && toggle(m.id)}
            >
              <span className="pick-chip-avatar"><Avatar name={m.name} color={m.color} photo={m.photo} /></span>
              <span className="pick-chip-name">{m.name}</span>
            </Tap>
          ))}
        </div>
        {relay && seats.length >= 2 && (
          <p className="nf-opt-note on">
            {t('Team 1: {a}; Team 2: {b}', { a: teams[0].map((x) => x.name).join(', '), b: teams[1].map((x) => x.name).join(', ') })}
          </p>
        )}
        {!known && !relay && people.length > 2 && <p className="fine-print">{t('Everyone else watches the table.')}</p>}
        <section className="section">
          <h3 className="section-title">{t('Variant')}</h3>
          <div className="nf-opt" role="radiogroup" aria-label={t('Variant')}>
            {([false, true] as const).map((spit) => (
              <button key={String(spit)} type="button" role="radio" aria-checked={!!setup.spit === spit} className={`nf-pill${!!setup.spit === spit ? ' on' : ''}`} onClick={() => setSetup({ ...setup, spit })}>
                {spit ? t('Spit') : t('Speed')}
              </button>
            ))}
          </div>
          {setup.spit && <p className="nf-opt-note on">{t('Spit: a whole deck each and four cards face up that refill by themselves. When nobody can play, you both turn over a card: Spit! One game.')}</p>}
        </section>
        <OldApps members={people} />
        {setup.spit ? <OldPhones members={people} cap={SPIT_CAP} custom /> : <RulesPanel setup={setup} onChange={setSetup} />}
        {!setup.spit && <OldPhones members={people} cap={CAP} custom={!isClassic(rules)} />}
        <div className="sticky-action">
          <BigButton size="xl" disabled={seats.length < 2} onClick={deal}>
            {people.length < 2 ? t('Waiting for players…') : seats.length < 2 ? t('Pick two players') : t('Deal the cards')}
          </BigButton>
        </div>
      </div>
    );
  }

  const g = match.game;
  const me = match.seats.findIndex((s) => s.id === myId);
  const playing = me >= 0;
  const mine = (playing ? me : 0) as Who;
  const them = (mine === 0 ? 1 : 0) as Who;

  const nope = (i: number) => {
    buzz([30, 30, 30]);
    shake(document.querySelectorAll('.sp-mine .sp-card')[i]);
    const now = Date.now();
    misses.current = [...misses.current.filter((at) => now - at < SPAM_WINDOW), now];
    if (misses.current.length >= SPAM_MISSES) {
      misses.current = [];
      sfx.boo();
      buzz([60, 40, 60]);
      setLockedUntil(now + SPAM_LOCK);
    }
  };

  const tapCard = (i: number) => {
    if (lockedUntil > Date.now()) return;
    const side = g.sides[mine];
    const card = side.hand[i];
    if (overDrawn(g, mine)) {
      // Only the last extra card can go back first, so the pile ends up in order.
      if (i === side.hand.length - 1) {
        sfx.tick();
        buzz(10);
        act({ t: 'back' });
      } else nope(i);
      return;
    }
    if (g.phase !== 'play' || targetFor(g, card) == null) return nope(i);
    sfx.pop();
    buzz(12);
    act({ t: 'play', card });
  };

  const tapPile = () => {
    if (!g.sides[mine].pile.length || g.phase === 'over') return;
    sfx.tick();
    buzz(8);
    act({ t: 'draw' });
  };

  // Over: a plain end screen, as in the other games (not a box over the table).
  if (g.phase === 'over') {
    const won = g.winner === me;
    // A match over several games: this game counted. Seat 0 is always team 1 in a relay.
    const after = match.series && g.winner != null ? addDuel(match.series, g.winner) : null;
    const champ = after ? seriesWinner(after) : null;
    const sideName = (i: 0 | 1) => (match.teams ? t('Team {n}', { n: i + 1 }) : match.seats[i].name);
    // The next game of the match: Premium and the room checked again (else the match ends here).
    const inRoom = (x: Seat) => room.members.some((m) => m.id === x.id);
    const nextGame = () => {
      if (!after || champ != null) return;
      const rules = allowedSpeed(g.rules ?? CLASSIC_SPEED, (id) => unlocked(id, getEntitlements()));
      const seats = match.teams ? duelSeats(match.teams, after.duel) : match.seats;
      // Premium gone, an older app in the room, or a player of this duel left: the match ends here.
      if (!newSeries(rules) || outdated(room.members, CAP).length || !seats.every(inRoom)) return setHostMatch(null);
      setHostMatch({ game: newGame(undefined, rules), seats, count: 0, acks: match.acks, series: after, teams: match.teams });
    };
    // The same players again (a match starts over) with the host's setup, the rules checked again.
    const rematch = () => {
      const { game, rules } = dealWith(allowedSpeed(setup.rules, (id) => unlocked(id, getEntitlements())), room.members, setup.spit);
      const series = game.spit ? undefined : (newSeries(rules) ?? undefined);
      const teams = !game.spit && rules.mode === 'relay' && match.teams?.every((team) => team.every(inRoom)) ? match.teams : undefined;
      const seats = teams ? duelSeats(teams, 0) : match.seats;
      if (!seats.every(inRoom)) return setHostMatch(null);
      setHostMatch({ game, seats, count: 0, acks: match.acks, series, teams });
    };
    return (
      <div className="bd">
        <Finished game="speed" end={!after || champ != null} winner={match.teams ? null : match.seats[g.winner ?? 0].id} />
        <div className="bd-head center">
          <span className="kicker">{after ? t('Game {n}', { n: after.duel }) : t('Game over')}</span>
          <h2 className="bd-title big">{won ? t('You win') : t('{name} wins', { name: match.seats[g.winner ?? 0].name })}</h2>
          {after && (
            <p className="lead">
              {champ != null ? t('{name} wins the match', { name: sideName(champ) }) : `${sideName(0)} ${after.wins[0]} : ${after.wins[1]} ${sideName(1)}`}
            </p>
          )}
        </div>
        {isHost ? (
          <EndActions again={after && champ == null ? nextGame : rematch} againLabel={after && champ == null ? t('Next game') : undefined}>
            <BigButton variant="glass" onClick={() => setHostMatch(null)}>
              {t('Pick other players')}
            </BigButton>
          </EndActions>
        ) : (
          <EndActions />
        )}
      </div>
    );
  }

  return (
    <div className={`sp fill${playing ? '' : ' watching'}`}>
      {playing ? (
        <Opponent g={g} who={them} seat={match.seats[them]} />
      ) : (
        <>
          <Opponent g={g} who={1} seat={match.seats[1]} />
          <Opponent g={g} who={0} seat={match.seats[0]} />
        </>
      )}

      <Middle g={g} nobody={match.stuck ?? stuck(g)} count={g.phase === 'count' ? match.count : null}>
        {/* Ready? Over the table, not under your cards: nothing moves once the game starts. */}
        {!playing && g.phase === 'ready' && g.rules && (
          <div className="sp-ready">
            <p className="sp-ready-hint">{matchLine(match)}</p>
          </div>
        )}
        {playing && g.phase === 'ready' && (
          <div className="sp-ready">
            {g.rules && <p className="sp-ready-hint">{matchLine(match)}</p>}
            {!known && <p className="sp-ready-hint">{t('Tap a card to put it on a middle pile that’s one higher or lower. Ace goes on King or 2.')}</p>}
            {g.spit && <p className="sp-ready-hint">{t('Spit rules: your four cards refill from your pile by themselves.')}</p>}
            {g.ready[mine] ? (
              <BigButton variant="glass" disabled>
                {t('Waiting for {name}…', { name: match.seats[them].name })}
              </BigButton>
            ) : (
              <BigButton size="xl" onClick={() => act({ t: 'ready' })}>
                {t('Ready')}
              </BigButton>
            )}
          </div>
        )}
      </Middle>

      {playing && (
        <MyHalf
          g={g}
          who={mine}
          known={known}
          locked={lockedUntil > 0}
          onCard={tapCard}
          onPile={tapPile}
          onSort={() => act({ t: 'sort' })}
        />
      )}

    </div>
  );
}

/** Before a Premium game: how the match is played, and the score so far. */
function matchLine(m: Match) {
  const rules = m.game.rules ?? CLASSIC_SPEED;
  const limit = rules.hand === CLASSIC_SPEED.hand ? '' : ` ${t('Hand limit {n}.', { n: rules.hand })}`;
  const score = m.series ? ` ${t('Score {a} : {b}.', { a: m.series.wins[0], b: m.series.wins[1] })}` : '';
  return `${modeText(rules)}${limit}${score}`;
}

/** The other player: how many cards they have left, their hand face down. */
function Opponent({ g, who, seat }: { g: Game; who: Who; seat: Seat }) {
  const photoOf = usePhotoOf();
  const side = g.sides[who];
  const left = side.hand.length + side.pile.length;
  return (
    <div className="sp-opp" style={{ '--chip': seat.color } as CSSProperties}>
      <span className="bd-avatar xs" style={{ background: seat.color }}>
        <Avatar name={seat.name} color={seat.color} photo={photoOf(seat.id)} />
      </span>
      <span className="sp-opp-text">
        <span className="sp-name">{seat.name}</span>
      </span>
      <span className="sp-opp-hand" aria-hidden>
        {side.hand.map((_, i) => (
          <i key={i} className={i >= limitOf(g) ? 'extra' : ''} />
        ))}
      </span>
      <span className="sp-opp-left" aria-label={left === 1 ? t('1 card left') : t('{n} cards left', { n: left })}>
        {left}
      </span>
      {g.phase === 'ready' && <span className={`sp-opp-ready${g.ready[who] ? ' on' : ''}`}>{g.ready[who] ? t('Ready') : '…'}</span>}
    </div>
  );
}

/** Your side: your pile to draw from and the cards in your hand. */
function MyHalf({
  g,
  who,
  known,
  locked,
  onCard,
  onPile,
  onSort,
}: {
  g: Game;
  who: Who;
  known: boolean;
  locked: boolean;
  onCard: (i: number) => void;
  onPile: () => void;
  onSort: () => void;
}) {
  const side = g.sides[who];
  const left = side.hand.length + side.pile.length;
  const max = limitOf(g);
  const extra = side.hand.length - max;
  return (
    <section className="sp-mine">
      {extra > 0 && <p className="sp-warn">{extra === 1 ? t('Too many cards. Put 1 back.') : t('Too many cards. Put {n} back.', { n: extra })}</p>}

      <div className={`sp-hand${side.hand.length > max ? ' crowded' : ''}${locked ? ' locked' : ''}`}>
        {locked && (
          <span className="sp-locked" role="status">
            {t('Too fast. Wait a moment')}
          </span>
        )}
        {side.hand.map((c, i) => {
          const isExtra = i >= max;
          return (
            <button
              key={`${c.value}${c.suit}`}
              type="button"
              className={`sp-card${isExtra ? ' extra' : ''}${isExtra && i === side.hand.length - 1 ? ' back-next' : ''}`}
              onPointerDown={() => onCard(i)}
              aria-label={isExtra ? t('Put this card back') : t('Play this card')}
            >
              <CardFace card={c} />
            </button>
          );
        })}
        {!side.hand.length && g.phase !== 'over' && <span className="sp-hand-empty">{t('Draw from your pile')}</span>}
      </div>

      <div className="sp-info">
        <button type="button" className={`sp-pile${side.pile.length ? '' : ' empty'}`} onPointerDown={onPile} aria-label={t('Draw a card')}>
          {side.pile.length > 0 && <span className="sp-pile-count">{side.pile.length}</span>}
        </button>
        <span className="sp-info-text">
          <span className="sp-left">{left === 1 ? t('1 card left') : t('{n} cards left', { n: left })}</span>
          {g.spit && g.phase !== 'over' && <span className="sp-info-hint">{t('Your cards refill from this pile by themselves.')}</span>}
          {!known && !g.spit && g.phase !== 'over' && <span className="sp-info-hint">{max === 5 ? t('Tap your pile to draw. Never more than 5 in your hand.') : t('Tap your pile to draw. Never more than {n} in your hand.', { n: max })}</span>}
        </span>
        {g.phase !== 'over' && side.hand.length > 1 && (
          <SortButton
            disabled={extra > 0}
            onClick={() => {
              if (extra > 0) return;
              sfx.tick();
              buzz(10);
              onSort();
            }}
          />
        )}
      </div>

    </section>
  );
}

/** The middle of the table: the two side stacks and the two piles everyone plays on. */
function Middle({ g, nobody, count, children }: { g: Game; nobody: boolean; count: number | null; children?: ReactNode }) {
  const restart = g.middle[0].length > 0 || g.middle[1].length > 0;
  // The side stacks ran out and the middle was shuffled into new ones: they shuffle on the table.
  const stacked = g.stacks[0].length + g.stacks[1].length;
  const before = useRef(stacked);
  const [shuffles, setShuffles] = useState(0);
  useEffect(() => {
    if (stacked > before.current) setShuffles((n) => n + 1);
    before.current = stacked;
  }, [stacked]);
  return (
    <div className="sp-middle">
      <span key={`s0-${shuffles}`} className={`sp-stack${g.stacks[0].length ? '' : ' empty'}${shuffles ? ' shuffled' : ''}`}>{g.stacks[0].length || ''}</span>
      {g.middle.map((pile, p) => (
        <span key={p} className="sp-mid-pile">
          {pile.slice(-3).map((c, i, shown) => (
            // By place in the pile too: with Spit's two decks the same card can be in the middle twice.
            <span key={`${pile.length - shown.length + i}${c.value}${c.suit}`} className={`sp-mid-card${i === shown.length - 1 ? ' top' : ''}`} style={{ '--tilt': `${wobble(c) * 14}deg` } as CSSProperties}>
              <CardFace card={c} />
            </span>
          ))}
        </span>
      ))}
      <span key={`s1-${shuffles}`} className={`sp-stack${g.stacks[1].length ? '' : ' empty'}${shuffles ? ' shuffled' : ''}`}>{g.stacks[1].length || ''}</span>
      {nobody && (
        <span className="sp-stuck">
          <span className="sp-stuck-title">{t('Nobody can play')}</span>
          <span className="sp-stuck-sub">{g.spit ? t('Spit! You both turn over a card…') : t('Two new cards are coming…')}</span>
        </span>
      )}
      {/* The table dimmed and blurred all over while it counts down (it stays; only the number pops). */}
      {count != null && count > 0 && (
        <span className="sp-count">
          {restart && <span className="sp-count-label">{t('New cards in')}</span>}
          <span className="sp-count-n" key={count}>
            {count}
          </span>
        </span>
      )}
      {children}
    </div>
  );
}

/** A small number from a card, stable across renders: every card keeps its own crooked angle. */
function wobble(card: Card) {
  const h = Math.imul(card.value * 97 + SUITS.indexOf(card.suit) * 31 + 7919, 2654435761) >>> 0;
  return (h % 1000) / 1000 - 0.5;
}
