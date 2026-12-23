import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useCrewButton, useYourTurn } from '../../lib/turn';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import HandFan, { SortButton } from '../../components/HandFan';
import Sheet from '../../components/Sheet';
import Tap from '../../components/Tap';
import { t, tx } from '../../i18n';
import { buzz, sfx } from '../../lib/fx';
import { sortByColour, useSortedHand } from '../../lib/handSort';
import { flyIn, reducedMotion } from '../../lib/cardFly';
import { useCardDrag } from '../../lib/useCardDrag';
import { canSeal, useTable, type TableGame } from '../../net/table';
import { useApp } from '../../state/AppState';
import {
  callLast,
  COLORS,
  draw,
  MAX_PLAYERS,
  MIN_PLAYERS,
  newGame,
  pass,
  play,
  playable,
  take,
  type Card,
  type Color,
  type Entry,
  type Game,
  identical,
  jumpIn,
  top as topOf,
} from './logic';
import { allowedClash, CLASSIC_CLASH, cleanClash, isClassic } from './premium';
import RulesPanel, { cleanSetup } from './RulesPanel';
import { OldApps, OldPhones, useMay, useStored } from '../../premium/RulesBits';
import { outdated, ROOM_CAPS } from '../../net/protocol';
const CAP = ROOM_CAPS['color-clash'];

interface Seat {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

interface Shared {
  g: Game | null;
  seats: Seat[];
}

/** English; render with t(). */
export const COLOR_NAME: Record<Color, string> = { crimson: tx('Crimson'), azure: tx('Azure'), amber: tx('Amber'), jade: tx('Jade') };
const KIND_NAME: Record<Card['kind'], string> = {
  number: '',
  block: tx('Block'),
  turnaround: tx('Turnaround'),
  burden: tx('Burden'),
  spectrum: tx('Choose colour'),
  overload: tx('Overload'),
};

/** Rules from another phone or storage, checked again (a damaged one can't break the game). */
const checked = (g: Game): Game => (g.rules ? { ...g, rules: cleanClash(g.rules) } : g);
/** A new game with these rules (the classic game keeps its shape: no rules in it). */
const gameWith = (players: number, rules: typeof CLASSIC_CLASH) => newGame(players, undefined, isClassic(rules) ? undefined : rules);

/** What a phone may do at the table, for its own seat (the host makes it, or drops it). */
export type Move = { k: 'play'; id: number; color?: Color } | { k: 'take' } | { k: 'draw' } | { k: 'pass' } | { k: 'call' };

/** A card the phone may not see. Its id too: ids follow the printed deck, so an id tells the card. */
const BLANK_CARD: Card = Object.freeze({ id: -1, color: null, kind: 'number' });

/** The game on the host. Each phone sees its own hand; the deck and other hands only as counts. */
export const TABLE: TableGame<Shared, Move> = {
  initial: { g: null, seats: [] },
  move: (s, m, from) => {
    const me = s.seats.findIndex((x) => x.id === from);
    if (!s.g || me < 0) return null;
    const g = checked(s.g);
    let next = g;
    // Your turn: play it; out of turn: throw the very same card in (jumpIn checks the rules allow it).
    if (m.k === 'play') next = g.turn === me ? play(g, me, m.id, m.color) : jumpIn(g, me, m.id, m.color);
    else if (m.k === 'take') next = take(g, me);
    else if (m.k === 'draw') next = draw(g, me);
    else if (m.k === 'pass') next = pass(g, me);
    else if (m.k === 'call') next = callLast(g, me);
    return next === g ? null : { ...s, g: next };
  },
  mask: (s, id) => {
    if (!s.g) return s;
    const g = s.g;
    const me = s.seats.findIndex((x) => x.id === id);
    const blank = (cards: Card[]) => cards.map(() => BLANK_CARD);
    return {
      ...s,
      g: {
        ...g,
        deck: blank(g.deck),
        hands: g.hands.map((h, i) => (i === me ? h : blank(h))),
        // The card just drawn is in the drawer's hand: its id only for them.
        drawn: g.drawn == null || g.turn === me ? g.drawn : -1,
      },
    };
  },
};

/** Color Clash: every player on their own phone, their hand at the bottom. */
export default function ColorClash() {
  const { state, set, move, room, isHost, myId } = useTable('clash', TABLE);
  const [setup, setSetup] = useStored('color-clash:setup', cleanSetup);
  const may = useMay();
  const known = useApp().knows('color-clash');
  // Once per new state (a fresh object every render would re-run the table's effects).
  const game = useMemo(() => state.g && checked(state.g), [state.g]);
  // Everyone in the room: a phone that's locked for a moment still plays.
  const people = room.members;
  // Setting up: new players join the room (its code is in the crew sheet).
  useCrewButton((!state.g || state.seats.length < MIN_PLAYERS) && isHost ? 'room' : null);
  const [picked, setPicked] = useState<string[] | null>(null);

  if (!state.g || state.seats.length < MIN_PLAYERS) {
    if (!isHost) {
      const host = room.members.find((m) => m.host);
      return (
        <div className="bd">
          <div className="connecting">
            <h2 className="bd-title">{t('Color Clash')}</h2>
            <p className="lead">{host ? t('Waiting for {name} to deal…', { name: host.name }) : t('Waiting for the host to deal…')}</p>
          </div>
        </div>
      );
    }
    // Only phones whose hand can reach them sealed (an older app watches).
    const able = people.filter(canSeal);
    const chosen = (picked ?? able.slice(0, MAX_PLAYERS).map((m) => m.id)).filter((id) => able.some((m) => m.id === id));
    const toggle = (id: string) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id].slice(-MAX_PLAYERS));
    const seats: Seat[] = people.filter((m) => chosen.includes(m.id)).map((m) => ({ id: m.id, name: m.name, avatar: m.avatar, color: m.color }));
    return (
      <div className="bd">
        <div className="bd-head">
          <span className="kicker">{t('2 to 10 players, 7 cards each')}</span>
          <h2 className="bd-title big">{t('Color Clash')}</h2>
          {!known && <p className="lead">{t('Match the colour, the number or the action. First one out of cards wins.')}</p>}
        </div>
        <div className="cc-sample" aria-hidden>
          {COLORS.map((c, i) => (
            <CardFace key={c} card={{ id: -1 - i, color: c, kind: 'number', value: 7 }} />
          ))}
        </div>
        <h3 className="section-title">{t('Who plays?')}</h3>
        <div className="pick-grid">
          {people.map((m) => (
            <Tap key={m.id} className={`pick-chip${chosen.includes(m.id) ? ' selected' : ''}${m.online && canSeal(m) ? '' : ' offline'}`} style={{ '--chip': m.color } as CSSProperties} onClick={() => canSeal(m) && toggle(m.id)}>
              <span className="pick-chip-avatar">
                <Avatar name={m.name} color={m.color} photo={m.photo} />
              </span>
              <span className="pick-chip-name">{m.name}</span>
            </Tap>
          ))}
        </div>
        <RulesPanel setup={setup} onChange={setSetup} />
        <OldApps members={people} />
        <OldPhones members={room.members} cap={CAP} custom={!isClassic(allowedClash(setup.rules, may))} />
        <div className="sticky-action">
          <BigButton
            size="xl"
            disabled={seats.length < MIN_PLAYERS}
            onClick={() => {
              // Premium is checked as the game starts: without it, or with an older app in the room, the classic game.
              const rules = outdated(room.members, CAP).length ? CLASSIC_CLASH : allowedClash(setup.rules, may);
              set({ g: gameWith(seats.length, rules), seats });
            }}
          >
            {seats.length < MIN_PLAYERS ? t('At least 2 players') : t('Deal the cards')}
          </BigButton>
        </div>
      </div>
    );
  }

  const me = state.seats.findIndex((s) => s.id === myId);
  const photoOf = (id: string) => room.members.find((m) => m.id === id)?.photo;
  return (
    <Table
      g={game ?? state.g}
      seats={state.seats}
      me={me}
      photoOf={photoOf}
      isHost={isHost}
      move={move}
      onNewGame={() => set((s) => ({ ...s, g: null }))}
    />
  );
}

function Table({
  g,
  seats,
  me,
  photoOf,
  isHost,
  move,
  onNewGame,
}: {
  g: Game;
  seats: Seat[];
  me: number;
  photoOf: (id: string) => string | undefined;
  isHost: boolean;
  move: (m: Move) => void;
  onNewGame: () => void;
}) {
  const [wild, setWild] = useState<Card | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [browse, setBrowse] = useState(false);
  const [sorted, toggleSort] = useSortedHand();
  const table = useRef<HTMLDivElement>(null);
  // Where the card you just played was (in your hand, or where you let go of it): it flies from there.
  const launch = useRef<{ rect: DOMRect; at: number } | null>(null);
  const name = (i: number) => seats[i]?.name ?? t('Someone');
  const hand = me >= 0 ? g.hands[me] : [];
  const shown = sorted ? sortByColour(hand, (c) => c.color, worth, COLORS) : hand;
  const playing = g.winner == null;
  const myTurn = me >= 0 && g.turn === me && playing;
  useYourTurn(myTurn);
  // Dazwischen werfen: the very same card as the top one may go in out of turn.
  const canJump = (c: Card) => !!g.rules?.jumpIn && playing && me >= 0 && g.turn !== me && identical(c, topOf(g));
  const canPlay = (c: Card) => (myTurn && playable(g, me, c)) || canJump(c);
  const anyFits = myTurn && hand.some((c) => playable(g, me, c));
  // Nothing to play: the deck is where to go (it says so, gently, until you do).
  const mustDraw = myTurn && !g.penalty && g.drawn == null && !anyFits;
  const mustTake = myTurn && !!g.penalty && !anyFits;
  const canCall = me >= 0 && g.lastCard?.seat === me && !g.lastCard.called && playing;
  const picked = sel != null ? hand.find((c) => c.id === sel && canPlay(c)) : undefined;
  const big = hand.length > 8;
  // A short phone (an SE) holds its cards a little smaller, so the whole table fits.
  const tall = typeof window === 'undefined' ? 1 : Math.max(0.74, Math.min(1, window.innerHeight / 860));

  // Your hand shrinks back below a browse's worth: the fan again.
  useEffect(() => {
    if (!big) setBrowse(false);
  }, [big]);

  // Every move once on every phone: the card played flies onto the pile, the cards drawn fly from
  // the deck to whoever draws them, a word pops up for the rest.
  const [toast, setToast] = useState<{ key: number; text: string; tone: 'good' | 'bad' | 'plain' } | null>(null);
  const seen = useRef(g.seq);
  const topRef = useRef<HTMLSpanElement>(null);
  // Your cards and the deck's size before this move: what's new flies in, a deck that grew was shuffled.
  const had = useRef(new Set(hand.map((c) => c.id)));
  const deckWas = useRef(g.deck.length);
  const [shuffles, setShuffles] = useState(0);
  useLayoutEffect(() => {
    const before = had.current;
    had.current = new Set(hand.map((c) => c.id));
    if (g.deck.length > deckWas.current) setShuffles((n) => n + 1);
    deckWas.current = g.deck.length;
    if (g.seq === seen.current) return;
    seen.current = g.seq;
    const box = table.current;
    if (!box) return;
    // (The others sit over the table, not in it: looked up in the whole page.)
    const seatDeck = (i: number) => (i === me ? document.querySelector('.cc-hand') : document.querySelector(`.cc-others [data-seat="${i}"] .cc-seat-deck`));
    const deck = box.querySelector('.cc-deck-stack');
    let delay = 0;
    for (const e of g.events) {
      if (e.k === 'play') {
        const el = topRef.current;
        const from = e.by === me && launch.current && performance.now() - launch.current.at < 4000 ? launch.current.rect : seatDeck(e.by)?.getBoundingClientRect();
        launch.current = null;
        if (el && from) flyIn(el, from);
        sfx.pop();
      } else if (e.k === 'draw' || e.k === 'take' || e.k === 'forgot') {
        // Into your hand: each back lands right where its card now sits, and the card shows as it lands.
        const fresh = e.by === me ? [...document.querySelectorAll<HTMLElement>('.cc-hand [data-card]')].filter((el) => !before.has(Number(el.dataset.card))) : [];
        if (deck && fresh.length) delay = flyInto(deck.getBoundingClientRect(), fresh, delay);
        else {
          const seat = seatDeck(e.by);
          const to = seat?.getBoundingClientRect();
          if (deck && to) {
            const landed = flyBacks(deck.getBoundingClientRect(), to, e.n, delay);
            if (seat instanceof HTMLElement) gotCards(seat, e.n, landed);
            delay = landed;
          }
        }
      }
    }
    const last = [...g.events].reverse().find((e) => e.k !== 'play' && e.k !== 'draw');
    if (last) setToast({ key: g.seq, text: toastText(last, name, me), tone: last.k === 'called' ? 'good' : last.k === 'forgot' ? 'bad' : 'plain' });
    if (g.events.some((e) => e.k === 'forgot' && e.by === me)) buzz([20, 40, 20]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.seq]);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 1700);
    return () => window.clearTimeout(id);
  }, [toast]);

  if (g.winner != null) {
    return (
      <div className="bd">
        <Finished game="color-clash" end winner={seats[g.winner].id} />
        <div className="bd-head center">
          <h2 className="bd-title big">{g.winner === me ? t('You’re out of cards: you win') : t('{name} is out of cards and wins', { name: name(g.winner) })}</h2>
        </div>
        <div className="cc-results">
          {seats.map((s, i) => (
            <span key={s.id} className="cc-result">
              <span className="bd-avatar xs" style={{ background: s.color }}>
                <Avatar name={s.name} color={s.color} photo={photoOf(s.id)} />
              </span>
              <span>{s.name}</span>
              <span className="cc-result-n">{t('{n} cards', { n: g.hands[i].length })}</span>
            </span>
          ))}
        </div>
        <EndActions again={isHost ? onNewGame : undefined} />
      </div>
    );
  }

  const status = g.penalty
    ? myTurn
      ? anyFits
        ? t('{n} cards for you: pass them on with a {card}, or take them', { n: g.penalty.n, card: t(KIND_NAME[g.penalty.kind]) })
        : t('{n} cards for you: take them, then play', { n: g.penalty.n })
      : t('{name} takes {n} or passes them on', { name: name(g.turn), n: g.penalty.n })
    : myTurn
      ? g.drawn != null
        ? t('Play the card you drew, or keep it')
        : mustDraw
          ? t('Nothing fits: draw a card')
          : t('Your turn')
      : t('{name}’s turn', { name: name(g.turn) });
  const hint = myTurn && picked ? t('Tap it again or drag it onto the pile') : myTurn && anyFits && !g.penalty && g.drawn == null ? t('Tap a card to pick it') : '\u00a0';

  const playCard = (c: Card, from: HTMLElement | null) => {
    if (!canPlay(c)) return false;
    if (from) launch.current = { rect: from.getBoundingClientRect(), at: performance.now() };
    if (!c.color) {
      setWild(c);
      return false;
    }
    buzz(10);
    setSel(null);
    move({ k: 'play', id: c.id });
    return true;
  };
  const onTap = (c: Card, el: HTMLElement) => {
    if (!canPlay(c)) return;
    if (sel === c.id) return void playCard(c, el);
    sfx.tick();
    buzz(6);
    setSel(c.id);
  };
  const onPile = () => {
    if (!picked) return;
    playCard(picked, document.querySelector<HTMLElement>(`[data-card="${picked.id}"]`));
  };
  const onDeck = () => {
    if (!myTurn) return;
    if (g.penalty) {
      buzz([15, 30, 15]);
      return move({ k: 'take' });
    }
    if (g.drawn != null) return;
    buzz(10);
    setSel(null);
    move({ k: 'draw' });
  };

  // The others round the table, in turn order from your left; you at the bottom.
  const others = seats.map((_, i) => i).filter((i) => i !== me);
  const order = me >= 0 ? others.map((_, k) => (me + 1 + k) % seats.length) : others;
  const pile = g.discard.slice(-4);
  const topCard = pile[pile.length - 1];

  return (
    <div className={`cc fill${big ? ' big-hand' : ''}`}>
      {/* The others across the table, in turn order from your left; you at the bottom. */}
      <div className={`cc-others${order.length > 4 ? ' many' : ''}`}>
        {order.map((i) => {
          const s = seats[i];
          const n = g.hands[i].length;
          return (
            <div
              key={s.id}
              data-seat={i}
              className={`cc-seat${g.turn === i ? ' on' : ''}${n === 1 ? ' last' : ''}${order.length > 4 ? ' small' : ''}`}
            >
              {/* Whose turn: an arrow over them, bobbing. */}
              {g.turn === i && (
                <svg className="cc-seat-turn" viewBox="0 0 24 16" aria-hidden>
                  <path d="M3 3h18L12 14Z" />
                </svg>
              )}
              {/* Their hand, face down, as a little stack: as many cards as they hold, the number on it. */}
              <span className="cc-seat-deck" role="img" aria-label={t('{name}: {n} cards', { name: s.name, n })}>
                {Array.from({ length: Math.min(n, 6) }, (_, j) => (
                  <i key={j} className="cc-back" style={{ '--k': j - (Math.min(n, 6) - 1) / 2 } as CSSProperties} />
                ))}
                <span className="cc-seat-n">{n}</span>
              </span>
              <span className="cc-seat-avatar bd-avatar" style={{ background: s.color }}>
                <Avatar name={s.name} color={s.color} photo={photoOf(s.id)} />
              </span>
              <span className="cc-seat-name">{s.name}</span>
            </div>
          );
        })}
      </div>

      <div className="cc-table" ref={table}>
        {/* Which way play goes round the table (with two it makes no difference). */}
        {seats.length > 2 && (
          <span key={g.dir} className={`cc-dir${g.dir < 0 ? ' back' : ''}`} role="img" aria-label={g.dir > 0 ? t('Play goes clockwise') : t('Play goes anticlockwise')}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M19 12a7 7 0 1 1-2.05-4.95" />
              <path className="head" d="M20.5 4.5v5h-5Z" />
            </svg>
          </span>
        )}
        <div className="cc-middle">
          <button
            type="button"
            className={`cc-deck${mustDraw || mustTake ? ' must' : ''}`}
            disabled={!myTurn || (g.drawn != null && !g.penalty)}
            onClick={onDeck}
            aria-label={g.penalty && myTurn ? t('Take {n} cards', { n: g.penalty.n }) : t('Draw a card')}
          >
            <span key={shuffles} className={`cc-deck-stack${shuffles ? ' shuffled' : ''}`}>
              <i className="cc-back" />
              <i className="cc-back" />
              <i className="cc-back" />
            </span>
            <span className="cc-deck-label">{g.penalty && myTurn ? t('Take {n}', { n: g.penalty.n }) : t('Draw')}</span>
          </button>
          <div className={`cc-pile${picked ? ' ready' : ''}`} data-drop="pile" onClick={onPile} aria-label={t('Top card; the colour is {color}', { color: t(COLOR_NAME[g.color]) })}>
            {pile.map((c) => (
              <span
                key={c.id}
                ref={c === topCard ? topRef : undefined}
                className={`cc-pile-card${c === topCard ? ' top' : ''}`}
                style={{ '--rest': rest(c.id) } as CSSProperties}
              >
                <CardFace card={c} big chosen={c === topCard && !c.color ? g.color : undefined} />
              </span>
            ))}
            {g.penalty && <span className="cc-penalty">+{g.penalty.n}</span>}
          </div>
        </div>
        {toast && (
          <span key={toast.key} className={`cc-toast ${toast.tone}`} role="status">
            {toast.text}
          </span>
        )}
      </div>

      <p className={`cc-status${myTurn ? ' mine' : ''}`} aria-live="polite">
        {status}
      </p>
      {g.rules && (g.rules.mode !== 'classic' || g.rules.jumpIn) && (
        <p className="pl-rules center">
          {[...(g.rules.mode === 'chaos' ? [t('Chaos: +2 and +4 answer each other')] : g.rules.mode === 'reverse' ? [t('Reverse: the next number down goes on too')] : []), ...(g.rules.jumpIn ? [t('Dazwischen werfen')] : [])].join('; ')}
        </p>
      )}
      {/* One place under it, as tall whatever it holds: a button to press, or else what to do. */}
      <div className="cc-actions">
        {!canCall && !(myTurn && g.penalty) && !(myTurn && g.drawn != null) && <p className="cc-hint">{hint}</p>}
        {canCall && (
          <button
            type="button"
            className="cc-call"
            onClick={() => {
              buzz([10, 30, 10]);
              move({ k: 'call' });
            }}
          >
            {t('Last card')}
          </button>
        )}
        {myTurn && g.penalty && (
          <button type="button" className={`cc-take${mustTake ? ' must' : ''}`} onClick={onDeck}>
            {t('Take {n} cards', { n: g.penalty.n })}
          </button>
        )}
        {myTurn && g.drawn != null && !g.penalty && (
          <button type="button" className="cc-pass" onClick={() => move({ k: 'pass' })}>
            {t('Keep it')}
          </button>
        )}
      </div>

      {/* Your hand, fanned as you'd hold it: what you may play now stands up, the one you picked
          higher still. A big hand can be laid out flat to look through. */}
      {me < 0 ? (
        <p className="fine-print">{t('Watching')}</p>
      ) : browse ? (
        <div className="fan-row cc-hand">
          <div className="cc-browse" aria-label={t('Your hand')}>
            {shown.map((c) => {
              const ok = canPlay(c);
              return (
                <button
                  key={c.id}
                  type="button"
                  data-card={c.id}
                  className={`cc-hand-card${ok ? ' ok' : ' dim'}${sel === c.id && ok ? ' picked' : ''}`}
                  aria-pressed={sel === c.id && ok}
                  onClick={(e) => onTap(c, e.currentTarget)}
                  aria-label={cardName(c)}
                  aria-disabled={!ok}
                >
                  <CardFace card={c} />
                </button>
              );
            })}
          </div>
          <div className="fan-tools">
            <BrowseButton on onClick={() => setBrowse(false)} />
            <SortButton
              on={sorted}
              onClick={() => {
                sfx.tick();
                toggleSort();
              }}
            />
          </div>
        </div>
      ) : (
        <HandFan
          className="cc-fan cc-hand"
          cards={shown}
          keyOf={(c) => c.id}
          width={Math.round((tall < 0.82 ? (hand.length <= 7 ? 96 : hand.length <= 10 ? 86 : hand.length <= 14 ? 74 : 64) : hand.length <= 7 ? 108 : hand.length <= 10 ? 94 : hand.length <= 14 ? 80 : 68) * tall)}
          ratio={1.33}
          sorted={sorted}
          onSort={toggleSort}
          aside={big ? <BrowseButton onClick={() => setBrowse(true)} /> : undefined}
          label={t('Your hand')}
          card={(c, angle) => (
            <HandCard
              card={c}
              angle={angle}
              ok={canPlay(c)}
              picked={sel === c.id}
              onTap={(el) => onTap(c, el)}
              onDrop={(target, el) => !!target?.closest('.cc-pile') && playCard(c, el)}
            />
          )}
        />
      )}

      {/* Which colour, for a Choose colour or an Overload. */}
      <Sheet open={!!wild} onClose={() => setWild(null)} title={t('Which colour?')} closeLabel={t('Cancel')}>
        <div className="cc-colors">
          {COLORS.filter((c) => !g.rules?.deck || g.rules.deck.colors.includes(c)).map((c) => (
            <button
              key={c}
              type="button"
              className={`cc-color ${c}`}
              onClick={() => {
                const card = wild;
                setWild(null);
                if (!card) return;
                buzz(10);
                setSel(null);
                move({ k: 'play', id: card.id, color: c });
              }}
            >
              <Shape color={c} />
              <span>{t(COLOR_NAME[c])}</span>
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

/** One card of your hand: tap to pick it (again to play it), or drag it onto the table. Inside its
 *  turned slot, so a drag is turned back to follow the finger, the card standing up straight. */
function HandCard({ card, angle, ok, picked, onTap, onDrop }: { card: Card; angle: number; ok: boolean; picked: boolean; onTap: (el: HTMLElement) => void; onDrop: (target: Element | null, el: HTMLElement | null) => boolean }) {
  const { ref, drag, handlers } = useCardDrag({ rotated: false, onTap, onDrop: (target) => onDrop(target, ref.current) });
  let style: CSSProperties | undefined;
  if (drag) {
    const r = (angle * Math.PI) / 180;
    const x = drag.dx * Math.cos(r) + drag.dy * Math.sin(r);
    const y = -drag.dx * Math.sin(r) + drag.dy * Math.cos(r);
    style = { transform: `translate(${x}px, ${y}px) rotate(${-angle}deg) scale(1.06)` };
  }
  return (
    <span
      ref={ref}
      data-card={card.id}
      role="button"
      tabIndex={ok ? 0 : -1}
      aria-label={cardName(card)}
      aria-disabled={!ok}
      className={`cc-hand-card${ok ? ' ok' : ' dim'}${picked && ok ? ' picked' : ''}${drag ? ' dragging' : ''}`}
      style={style}
      onKeyDown={(e) => {
        if (ok && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onTap(e.currentTarget);
        }
      }}
      {...(ok ? handlers : {})}
    >
      <CardFace card={card} />
    </span>
  );
}

/** Lays a big hand out flat to look through (or folds it back into a fan). */
function BrowseButton({ on, onClick }: { on?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`sort-btn${on ? ' on' : ''}`} aria-pressed={!!on} aria-label={t('Look through your cards')} onClick={onClick}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {on ? <path d="M8 4 4 8l4 4M16 12l4 4-4 4M4 8h11M20 16H9" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
      </svg>
    </button>
  );
}

/** How a card lies on the pile: a little turned and off centre, the same on every phone. */
function rest(id: number) {
  const a = ((id * 37) % 29) - 14;
  const x = ((id * 53) % 13) - 6;
  const y = ((id * 71) % 11) - 5;
  return `translate(${x}px, ${y}px) rotate(${a}deg)`;
}

/** Cards drawn: backs fly one after the other from the deck to whoever takes them (for everyone to
 *  see who drew, and how many): straight there, shrinking to their stack, gone as they land.
 *  Returns when the last one has landed. */
function flyBacks(from: DOMRect, to: DOMRect, n: number, delay: number) {
  if (reducedMotion()) return delay;
  const FLY = 380;
  const shown = Math.min(n, 6);
  const gap = n > 3 ? 80 : 120;
  for (let k = 0; k < shown; k++) {
    const dx = to.left + to.width / 2 - (from.left + from.width / 2) + (k - (shown - 1) / 2) * 4;
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const s = Math.max(0.3, Math.min(1, to.height / from.height));
    flyBack(from, [{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${s})` }], FLY, delay + k * gap);
  }
  return delay + (shown - 1) * gap + FLY;
}

/** One back in flight (on top of everything, gone when it lands). */
function flyBack(from: DOMRect, frames: Keyframe[], duration: number, delay: number) {
  const el = document.createElement('i');
  el.className = 'cc-back cc-fly';
  Object.assign(el.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  document.body.appendChild(el);
  const a = el.animate(frames, { duration, delay, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)', fill: 'backwards' });
  // It fades as it lands (the card or the stack under it takes over).
  el.animate([{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration, delay, fill: 'backwards' });
  a.onfinish = a.oncancel = () => el.remove();
}

/** Someone else got cards: their stack bumps and "+n" rises from it, once the backs have landed. */
function gotCards(seat: HTMLElement, n: number, at: number) {
  if (reducedMotion()) return;
  const r = seat.getBoundingClientRect();
  const tag = document.createElement('span');
  tag.className = 'cc-got';
  tag.textContent = `+${n}`;
  Object.assign(tag.style, { left: `${r.left + r.width / 2}px`, top: `${r.top - 10}px` });
  document.body.appendChild(tag);
  const a = tag.animate(
    [
      { opacity: 0, transform: 'translate(-50%, 0) scale(0.6)' },
      { opacity: 1, transform: 'translate(-50%, -14px) scale(1)', offset: 0.25 },
      { opacity: 1, transform: 'translate(-50%, -20px) scale(1)', offset: 0.75 },
      { opacity: 0, transform: 'translate(-50%, -28px) scale(1)' },
    ],
    { duration: 1100, delay: Math.max(0, at - 120), easing: 'ease-out', fill: 'backwards' },
  );
  a.onfinish = a.oncancel = () => tag.remove();
  seat.animate([{ scale: '1' }, { scale: '1.12' }, { scale: '1' }], { duration: 260, delay: Math.max(0, at - 60), easing: 'ease-out' });
}

/** Your new cards: a back flies from the deck to each one's place in your hand, and the card shows as
 *  it lands (the others in the hand make room meanwhile). */
function flyInto(from: DOMRect, cards: HTMLElement[], delay: number) {
  if (reducedMotion()) return delay;
  const FLY = 380;
  const gap = cards.length > 3 ? 90 : 140;
  cards.forEach((card, k) => {
    const to = card.getBoundingClientRect();
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const start = delay + k * gap;
    flyBack(from, [{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${to.width / from.width}, ${to.height / from.height})` }], FLY, start);
    card.animate([{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }], { duration: FLY, delay: start, fill: 'backwards' });
  });
  return delay + (cards.length - 1) * gap + FLY;
}

function cardName(c: Card) {
  if (c.kind === 'number') return `${t(COLOR_NAME[c.color!])} ${c.value}`;
  return c.color ? `${t(COLOR_NAME[c.color])} ${t(KIND_NAME[c.kind])}` : t(KIND_NAME[c.kind]);
}

function toastText(e: Entry, name: (i: number) => string, me: number) {
  switch (e.k) {
    case 'called':
      return e.by === me ? t('Last card') : t('{name}: last card', { name: name(e.by) });
    case 'forgot':
      return e.by === me ? t('You forgot “Last card”: +2') : t('{name} forgot “Last card”: +2', { name: name(e.by) });
    case 'take':
      return e.by === me ? t('You take {n}', { n: e.n }) : t('{name} takes {n}', { name: name(e.by), n: e.n });
    case 'skip':
      return e.by === me ? t('You sit out') : t('{name} sits out', { name: name(e.by) });
    default:
      return '';
  }
}

/** A card's place in a sorted hand within its colour: numbers, then Block, Turnaround, Burden, then the universal ones. */
const ORDER: Record<Card['kind'], number> = { number: 0, block: 10, turnaround: 11, burden: 12, spectrum: 20, overload: 21 };
const worth = (c: Card) => ORDER[c.kind] + (c.value ?? 0);

/** The colour's own shape: a diamond, a circle, a triangle, a square. */
export function Shape({ color }: { color: Color }) {
  return (
    <svg className="cc-shape" viewBox="0 0 40 40" aria-hidden>
      {color === 'crimson' && <path d="M20 3 37 20 20 37 3 20Z" />}
      {color === 'azure' && <circle cx="20" cy="20" r="16" />}
      {color === 'amber' && <path d="M17.4 6.5a3 3 0 0 1 5.2 0l13 22.5a3 3 0 0 1-2.6 4.5H7a3 3 0 0 1-2.6-4.5Z" />}
      {color === 'jade' && <rect x="5" y="5" width="30" height="30" rx="6" />}
    </svg>
  );
}

/**
 * A card, drawn like the printed deck: a dark edge, a white line, the colour with a pale oval across
 * it and the number (or action) big in the middle; in the corners what it is over its shape. The
 * universal ones dark, with the four colours as a wheel. On the pile, a universal card shows the
 * colour that was chosen: that quarter of its wheel lit, the rest dimmed.
 */
export function CardFace({ card, big, chosen }: { card: Card; big?: boolean; chosen?: Color }) {
  return (
    <span className={`cc-card ${card.color ?? 'universal'} ${card.kind}${big ? ' big' : ''}${card.value === 6 || card.value === 9 ? ' turnable' : ''}`}>
      {card.color && <span className="cc-oval" aria-hidden />}
      {/* The corners, as on a real card: what it is, readable with the cards fanned over it. */}
      <Corner card={card} />
      <Corner card={card} bottom />
      <span className="cc-mid" aria-hidden>
        {card.color ? (
          <Mark card={card} />
        ) : (
          <>
            <Wheel chosen={chosen} />
            <span className="cc-wheel-mark">
              <Mark card={card} />
            </span>
          </>
        )}
      </span>
    </span>
  );
}

/** What a card is: its number, +2 / +4, or the sign of its action. */
function Mark({ card }: { card: Card }) {
  if (card.kind === 'number') return <span className="cc-num">{card.value}</span>;
  if (card.kind === 'burden') return <span className="cc-num plus">+2</span>;
  if (card.kind === 'overload') return <span className="cc-num plus">+4</span>;
  return <ActionIcon kind={card.kind} />;
}

/** Block: a ring struck through. Turnaround: an arrow coming round. Choose colour: a four-point star. */
function ActionIcon({ kind }: { kind: Card['kind'] }) {
  return (
    <svg className="cc-icon" viewBox="0 0 40 40" aria-hidden>
      {kind === 'block' && (
        <>
          <circle cx="20" cy="20" r="14" />
          <path d="M10.1 29.9 29.9 10.1" />
        </>
      )}
      {kind === 'turnaround' && (
        <>
          <path d="M26 9.6A12 12 0 1 1 14 9.6" />
          <path className="fill" d="M20.6 5.6 11.7 5.3 15.9 13.4Z" />
        </>
      )}
      {kind === 'spectrum' && <path className="fill" d="M20 3C21 15 25 19 37 20 25 21 21 25 20 37 19 25 15 21 3 20 15 19 19 15 20 3Z" />}
    </svg>
  );
}

/** The four colours as a wheel, as on the universal cards (and their back). */
function Wheel({ chosen }: { chosen?: Color }) {
  const quarter: [Color, string][] = [
    ['crimson', 'M20 20V3A17 17 0 0 0 3 20Z'],
    ['azure', 'M20 20H37A17 17 0 0 0 20 3Z'],
    ['amber', 'M20 20H3A17 17 0 0 0 20 37Z'],
    ['jade', 'M20 20V37A17 17 0 0 0 37 20Z'],
  ];
  return (
    <svg className={`cc-wheel${chosen ? ' chosen' : ''}`} viewBox="0 0 40 40" aria-hidden>
      {quarter.map(([c, d]) => (
        <path key={c} d={d} className={`${c}${chosen === c ? ' on' : ''}`} />
      ))}
    </svg>
  );
}

/** A card's corner: what it is over its shape (a universal card's, a little wheel). */
function Corner({ card, bottom }: { card: Card; bottom?: boolean }) {
  return (
    <span className={`cc-corner${bottom ? ' bottom' : ''}`} aria-hidden>
      <span className="cc-corner-n">
        <Mark card={card} />
      </span>
      {card.color ? <Shape color={card.color} /> : <Wheel />}
    </span>
  );
}
