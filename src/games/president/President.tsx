import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useCrewButton, useYourTurn } from '../../lib/turn';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import { CardFace } from '../../components/PlayingCard';
import Tap from '../../components/Tap';
import { t, tx } from '../../i18n';
import { cardName, rankLabel, type Card } from '../../lib/cards';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { recordRank } from '../../lib/stats';
import { useShared } from '../../net/shared';
import { useApp } from '../../state/AppState';
import { HandSpread } from '../palace/Palace';
import { beats as beatsValue, canPlay, giveBack, lowWins, MAX_PLAYERS, MIN_PLAYERS, newGame, nextRound, pass, play, ranksFrom, same, toBeat, tournamentOver, type Entry, type Game, type Rank } from './logic';
import { allowedPresident, cleanPresident, isClassic } from './premium';
import RulesPanel, { cleanSetup } from './RulesPanel';
import { OldPhones, Standings, useMay, useStored } from '../../premium/RulesBits';
import { outdated } from '../../net/protocol';
import { CLASSIC_PRESIDENT } from './logic';
import { unlocked } from '../../premium/catalog';
import { getEntitlements } from '../../premium/store';
import Finished from '../../components/Finished';
import Glyph from '../../components/Glyph';
import type { GlyphName } from '../../lib/glyphs';

export interface Seat {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

interface Shared {
  g: Game | null;
  /** Who plays, in seat order (clockwise). */
  seats: Seat[];
}

/** English; render with t(). */
export const RANK_NAME: Record<Rank, string> = {
  president: tx('President'),
  vice: tx('Vice President'),
  citizen: tx('Citizen'),
  'vice-arschloch': tx('Vice Asshole'),
  arschloch: tx('Asshole'),
};
export const RANK_ICON: Record<Rank, GlyphName> = {
  president: 'crown',
  vice: 'medal',
  citizen: 'person',
  'vice-arschloch': 'down',
  arschloch: 'floor',
};

const group = (cards: Card[]) => (cards.length > 1 ? `${cards.length}× ${rankLabel(cards[0].value)}` : cardName(cards[0]));

/** The rules a guest's move must leave as they are (the host checks, net/shared.ts). */
const rulesInPlay = (s: Shared) => s.g?.rules ?? null;

/** Rules from another phone or storage, checked again (a damaged one can't break the game). */
function checked(g: Game): Game {
  if (!g.rules && !g.points && g.flipped === undefined) return g;
  const { points, flipped, ...rest } = g;
  const okPoints = Array.isArray(points) && points.length === g.hands.length && points.every((n) => Number.isInteger(n) && n >= 0);
  return { ...rest, ...(g.rules ? { rules: cleanPresident(g.rules) } : {}), ...(okPoints ? { points } : {}), ...(flipped === true ? { flipped } : {}) };
}

/** President: every player on their own phone. */
export default function President() {
  const { state, set, room, isHost, myId } = useShared<Shared>('pres', { g: null, seats: [] }, rulesInPlay);
  const known = useApp().knows('president');
  // Everyone in the room: a phone that's locked for a moment still plays.
  const people = room.members;
  // Setting up: new players join the room (its code is in the crew sheet).
  useCrewButton((!state.g || state.seats.length < MIN_PLAYERS) && isHost ? 'room' : null);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [setup, setSetup] = useStored('president:setup', cleanSetup);
  // Once per new state (a fresh object every render would re-run the table's effects).
  const game = useMemo(() => state.g && checked(state.g), [state.g]);
  const may = useMay();

  /* ---------- Lobby ---------- */
  if (!state.g || state.seats.length < MIN_PLAYERS) {
    if (!isHost) {
      const host = room.members.find((m) => m.host);
      return (
        <div className="bd">
          <div className="connecting">
            <div className="connecting-emoji">👔</div>
            <h2 className="bd-title">{t('President')}</h2>
            <p className="lead">{host ? t('Waiting for {name} to deal…', { name: host.name }) : t('Waiting for the host to deal…')}</p>
          </div>
        </div>
      );
    }
    const chosen = (picked ?? people.slice(0, MAX_PLAYERS).map((m) => m.id)).filter((id) => people.some((m) => m.id === id));
    const toggle = (id: string) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id].slice(-MAX_PLAYERS));
    const seats: Seat[] = people
      .filter((m) => chosen.includes(m.id))
      .map((m) => ({ id: m.id, name: m.name, avatar: m.avatar, color: m.color }));
    return (
      <div className="bd">
        <div className="bd-head">
          <span className="kicker">{t('3 to 6 players, 32 cards')}</span>
          <h2 className="bd-title big">{t('President')}</h2>
          {!known && <p className="lead">{t('Each player on their own phone. Get rid of your cards first: the last one is the Asshole.')}</p>}
        </div>
        <h3 className="section-title">{t('Who plays?')}</h3>
        <div className="pick-grid">
          {people.map((m) => (
            <Tap key={m.id} className={`pick-chip${chosen.includes(m.id) ? ' selected' : ''}${m.online ? '' : ' offline'}`} style={{ '--chip': m.color } as CSSProperties} onClick={() => toggle(m.id)}>
              <span className="pick-chip-avatar">
                <Avatar name={m.name} color={m.color} photo={m.photo} />
              </span>
              <span className="pick-chip-name">{m.name}</span>
            </Tap>
          ))}
        </div>
        {!known && <p className="fine-print">{t('Everyone else in the room watches.')}</p>}
        <RulesPanel setup={setup} onChange={setSetup} />
        <OldPhones members={room.members} custom={!isClassic(allowedPresident(setup.rules, may))} />
        <div className="sticky-action">
          <BigButton
            size="xl"
            disabled={seats.length < MIN_PLAYERS}
            onClick={() => {
              // Premium is checked as the game starts: without it, the classic game.
              // A phone with an older app would play the classic rules: then the classic game for everyone.
              const rules = outdated(room.members).length ? CLASSIC_PRESIDENT : allowedPresident(setup.rules, may);
              set({ g: newGame(seats.length, undefined, isClassic(rules) ? undefined : rules), seats });
            }}
          >
            {seats.length < MIN_PLAYERS ? t('At least 3 players') : t('Deal the cards')}
          </BigButton>
        </div>
      </div>
    );
  }

  const me = state.seats.findIndex((s) => s.id === myId);
  // Photos come from the room (sent once when a phone joins), not with every move.
  const photoOf = (id: string) => room.members.find((m) => m.id === id)?.photo;
  return (
    <Table
      g={game ?? state.g}
      seats={state.seats}
      photoOf={photoOf}
      me={me}
      known={known}
      isHost={isHost}
      connected={isHost || room.status === 'open'}
      act={(next) => set((s) => (s.g ? { ...s, g: next(checked(s.g)) } : s))}
      onNewGame={() => set((s) => ({ ...s, g: null }))}
      oldPhones={outdated(room.members).length > 0}
    />
  );
}

function entryText(e: Entry, seats: Seat[]) {
  const name = (i: number) => seats[i]?.name ?? t('Someone');
  if (e.k === 'pass') return t('{name} passes.', { name: name(e.by) });
  if (e.k === 'close') return t('Nobody beats {name}: they lead.', { name: name(e.by) });
  if (e.k === 'give') return t('{from} gives {to} {n} cards.', { from: name(e.from), to: name(e.to), n: e.n });
  const text = t('{name} plays {cards}.', { name: name(e.by), cards: group(e.cards) });
  return e.out ? `${text} ${t('Out of cards')}` : text;
}

/** Who passed since the last play in this trick (they're shown as passed). */
function passedSince(g: Game) {
  const passed = new Set<number>();
  for (let i = g.log.length - 1; i >= 0; i--) {
    const e = g.log[i];
    if (e.k !== 'pass') break;
    passed.add(e.by);
  }
  return g.trick.length ? passed : new Set<number>();
}

function Table({
  g,
  seats,
  photoOf,
  me,
  known,
  isHost,
  connected,
  act,
  onNewGame,
  oldPhones,
}: {
  g: Game;
  seats: Seat[];
  photoOf: (id: string) => string | undefined;
  me: number;
  known: boolean;
  isHost: boolean;
  connected: boolean;
  act: (next: (g: Game) => Game) => void;
  onNewGame: () => void;
  /** A phone in the room has an older app: from the next round on, the classic rules. */
  oldPhones: boolean;
}) {
  const [sel, setSel] = useState<Card[]>([]);
  const [sip, setSip] = useState<{ id: number; text: string } | null>(null);
  const hand = me >= 0 ? g.hands[me] : [];
  const top = toBeat(g);
  const myTurn = me >= 0 && g.phase === 'play' && g.turn === me;
  useYourTurn(myTurn);
  const owe = me >= 0 && g.phase === 'exchange' ? g.owed.find((o) => o.from === me) : undefined;
  const passed = passedSince(g);
  const last = g.log.at(-1);
  const ranks = g.phase === 'done' ? ranksFrom(g.out) : g.ranks;

  // A new state (someone moved) clears the selection.
  const key = JSON.stringify([g.hands[me] ?? [], g.turn, g.phase, g.log.length, g.round]);
  useEffect(() => setSel([]), [key]);

  // Your own moments, as they happen: passing, the end of a round.
  const seen = useRef<string | null>(null);
  useEffect(() => {
    const id = `${g.round}:${g.log.length}:${JSON.stringify(last)}:${g.phase}`;
    if (seen.current === null || seen.current === id) {
      seen.current = id;
      return;
    }
    seen.current = id;
    let text = '';
    if (g.phase === 'done' && me >= 0) {
      const r = ranksFrom(g.out)[me];
      if (r === 'president') celebrate();
      recordRank(r);
    } else if (g.log.slice(last?.k === 'close' ? -2 : -1).some((e) => e.k === 'pass' && e.by === me)) {
      // Your pass (and the trick it closed, if it did).
      text = t('Passed');
    }
    if (text) {
      setSip({ id: Date.now(), text });
      buzz([40, 30, 40]);
    }
    if (last?.k === 'play') sfx.pop();
  }, [g.round, g.log.length, g.phase, last, me, g.out]);
  useEffect(() => {
    if (!sip) return;
    const timer = window.setTimeout(() => setSip(null), 1600);
    return () => window.clearTimeout(timer);
  }, [sip]);

  // It's your turn: a buzz.
  useEffect(() => {
    if (myTurn) buzz([60, 40, 60]);
  }, [myTurn]);

  const count = (v: number) => hand.filter((c) => c.value === v).length;
  const beats = (c: Card) => !top || (beatsValue(g, c.value, top.cards[0].value) && count(c.value) >= top.cards.length);

  const tap = (c: Card) => {
    if (owe) {
      setSel((x) => (x.some((y) => same(y, c)) ? x.filter((y) => !same(y, c)) : [...x, c].slice(-owe.n)));
      sfx.pop();
      return;
    }
    if (!myTurn) return;
    if (!beats(c)) {
      buzz([30, 30, 30]);
      return;
    }
    sfx.pop();
    buzz(10);
    setSel((x) => {
      // On a trick: as many as it takes, all at once.
      if (top) return x.length && x[0].value === c.value ? [] : hand.filter((y) => y.value === c.value).slice(0, top.cards.length);
      if (x.some((y) => same(y, c))) return x.filter((y) => !same(y, c));
      return x.length && x[0].value === c.value ? [...x, c] : [c];
    });
  };
  const selOk = myTurn && canPlay(g, me, sel);

  let headline: string;
  if (g.phase === 'done') headline = t('Round over');
  else if (g.phase === 'exchange') {
    const waiting = g.owed.map((o) => seats[o.from]?.name).filter(Boolean);
    headline = owe ? t('Give {n} back to {name}', { n: owe.n, name: seats[owe.to].name }) : t('Waiting for {names}…', { names: waiting.join(', ') });
  } else if (myTurn) headline = top ? t('Beat it, or pass') : t('Your lead');
  else headline = t('{name}’s turn', { name: seats[g.turn]?.name ?? '' });

  return (
    <div className="as fill">
      {/* Rounds go on and on: the game counts once its first round is over. */}
      {(g.round > 1 || g.phase === 'done') && <Finished game="president" />}
      <div className={`pl-status${myTurn || owe ? ' mine' : ''}`}>
        <span className="pl-status-text">{headline}</span>
        {/* Always there, empty or not: the table below keeps its size from turn to turn. */}
        <span className="pl-status-sub">{last && g.phase !== 'done' ? entryText(last, seats) : null}</span>
      </div>

      <div className="as-seats">
        {seats.map((s, i) => {
          const r = ranks[i];
          const place = g.out.indexOf(i);
          return (
            <span
              key={s.id}
              className={`as-seat${g.phase === 'play' && g.turn === i ? ' turn' : ''}${passed.has(i) ? ' passed' : ''}${place >= 0 && g.phase !== 'done' ? ' out' : ''}`}
              style={{ '--chip': s.color } as CSSProperties}
            >
              <span className="as-seat-avatar">
                <Avatar name={s.name} color={s.color} photo={photoOf(s.id)} />
                {r && (
                  <span className="as-seat-rank">
                    <Glyph name={RANK_ICON[r]} />
                  </span>
                )}
              </span>
              <span className="as-seat-name">{i === me ? t('You') : s.name}</span>
              <span className="as-seat-sub">{place >= 0 && g.phase !== 'done' ? `#${place + 1}` : passed.has(i) ? t('passed') : t('{n} cards', { n: g.hands[i].length })}</span>
            </span>
          );
        })}
      </div>

      {g.phase === 'done' ? (
        <RoundOver
          g={g}
          seats={seats}
          me={me}
          isHost={isHost}
          // The next round: Premium and the rules checked again (without it, the classic rules from here on).
          onNext={() =>
            act((x) => {
              if (!x.rules) return nextRound(x);
              // An older app in the room: a tournament ends here, with its standings (counted so far);
              // otherwise the classic game from here on (no rules left in the state).
              if (oldPhones && x.rules.rounds) return { ...x, rules: { ...x.rules, rounds: x.round } };
              if (oldPhones) return nextRound((({ rules: _dropped, ...rest }) => rest)(x));
              const rules = allowedPresident(x.rules, (id) => unlocked(id, getEntitlements()));
              // Premium ran out: the classic game, with no rules key (as a classic game starts).
              if (isClassic(rules)) return nextRound((({ rules: _dropped, ...rest }) => rest)(x));
              return nextRound({ ...x, rules });
            })
          }
          onNewGame={onNewGame}
        />
      ) : (
        <>
          <div className="as-table">
            {top ? (
              <div className="as-trick" key={`${g.round}:${g.log.length}`}>
                <span className="as-trick-cards" style={{ '--n': top.cards.length } as CSSProperties}>
                  {top.cards.map((c, i) => (
                    <span key={`${c.value}${c.suit}`} className="as-trick-card" style={{ '--i': i } as CSSProperties}>
                      <CardFace card={c} />
                    </span>
                  ))}
                </span>
                <span className="as-trick-by">{seats[top.by]?.name}</span>
              </div>
            ) : (
              <span className="as-empty">{g.phase === 'exchange' ? t('Swapping cards') : me === g.turn ? t('You lead') : t('{name} leads', { name: seats[g.turn]?.name ?? '' })}</span>
            )}
            {/* On the table, not under it: the table keeps its size. */}
            {me >= 0 && g.got[me]?.length > 0 && g.phase === 'exchange' && (
              <p className="as-got">
                {t('You got: {cards}', { cards: g.got[me].map(cardName).join(' ') })}
              </p>
            )}
          </div>

          {me >= 0 && (
            <HandSpread
              cards={hand}
              isSelected={(c) => sel.some((y) => same(y, c))}
              isDim={myTurn ? (c) => !beats(c) : undefined}
              onTap={myTurn || owe ? tap : undefined}
              empty={g.out.includes(me) ? t('Out of cards. Watch the others fight it out.') : undefined}
            />
          )}

          <div className={`pl-actions pl-turn-actions${known ? '' : ' teach'}`}>
            {(myTurn || owe) && !connected ? (
              <BigButton variant="glass" disabled>
                {t('Reconnecting…')}
              </BigButton>
            ) : owe ? (
              <BigButton disabled={sel.length !== owe.n} onClick={() => act((x) => giveBack(x, me, sel))}>
                {sel.length === owe.n ? t('Give {cards}', { cards: sel.map(cardName).join(' ') }) : t('Pick {n} cards', { n: owe.n })}
              </BigButton>
            ) : myTurn ? (
              <div className="pl-action-row">
                <BigButton disabled={!selOk} onClick={() => act((x) => play(x, me, sel))}>
                  {selOk ? t('Play {cards}', { cards: group(sel) }) : t('Pick cards')}
                </BigButton>
                {top && (
                  <BigButton variant="danger" className="as-pass" onClick={() => act((x) => pass(x, me))}>
                    {t('Pass')}
                  </BigButton>
                )}
              </div>
            ) : null}
            {g.phase === 'play' && lowWins(g) && <p className="pl-hint">{g.flipped ? t('Revolution: low beats high') : t('Reverse: low beats high')}</p>}
            {g.phase === 'play' && !known && myTurn && connected && (
              <p className="pl-hint">
                {top
                  ? lowWins(g)
                    ? t('Play {n}× one value lower than {rank}, or pass.', { n: top.cards.length, rank: rankLabel(top.cards[0].value) })
                    : t('Play {n}× one value higher than {rank}, or pass.', { n: top.cards.length, rank: rankLabel(top.cards[0].value) })
                  : t('Lead one card or several of one value.')}
              </p>
            )}
          </div>
        </>
      )}
      {sip && (
        <span key={sip.id} className="as-sip" aria-live="polite">
          {sip.text}
        </span>
      )}
    </div>
  );
}

function RoundOver({ g, seats, me, isHost, onNext, onNewGame }: { g: Game; seats: Seat[]; me: number; isHost: boolean; onNext: () => void; onNewGame: () => void }) {
  const ranks = ranksFrom(g.out);
  return (
    <div className="as-over">
      <ol className="as-ranks">
        {g.out.map((seat) => {
          const r = ranks[seat];
          return (
            <li key={seat} className={`as-rank as-rank-${r}${seat === me ? ' me' : ''}`}>
              <span className="as-rank-emoji">
                <Glyph name={RANK_ICON[r]} />
              </span>
              <span className="as-rank-text">
                <strong>{seats[seat]?.name}</strong>
                <small>{t(RANK_NAME[r])}</small>
              </span>
            </li>
          );
        })}
      </ol>
      {g.rules?.rounds && g.points ? (
        <Standings names={seats.map((s) => s.name)} score={g.points} best="high" played={Math.min(g.round, g.rules.rounds)} games={g.rules.rounds} unit={(n) => (n === 1 ? t('1 point') : t('{n} points', { n }))} />
      ) : null}
      <div className="sticky-action stack">
        {isHost ? (
          <>
            {!tournamentOver(g) && (
              <BigButton size="xl" onClick={onNext}>
                {t('Next round')}
              </BigButton>
            )}
            <BigButton variant="glass" onClick={onNewGame}>
              {t('New players')}
            </BigButton>
          </>
        ) : (
          <p className="fine-print">{t('The host deals the next round.')}</p>
        )}
      </div>
    </div>
  );
}
