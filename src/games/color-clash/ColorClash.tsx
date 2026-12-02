import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useCrewButton, useYourTurn } from '../../lib/turn';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import { EndMark } from '../../components/Finished';
import HandFan, { SortButton } from '../../components/HandFan';
import Sheet from '../../components/Sheet';
import Tap from '../../components/Tap';
import { t, tx } from '../../i18n';
import { buzz, sfx } from '../../lib/fx';
import { sortByColour, useSortedHand } from '../../lib/handSort';
import { flyIn, reducedMotion } from '../../lib/cardFly';
import { useCardDrag } from '../../lib/useCardDrag';
import { useBox } from '../../lib/useBox';
import { useShared } from '../../net/shared';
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
import { OldPhones, Standings, useMay, useStored } from '../../premium/RulesBits';
import { unlocked } from '../../premium/catalog';
import { getEntitlements } from '../../premium/store';
import { addGame, cleanTour, newTour, tourOver, type Tour } from '../../premium/tournament';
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
  /** Premium: a tournament over several games (the wins before the game in play). */
  tour?: Tour;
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

/** The rules a guest's move must leave as they are (the host checks, net/shared.ts). */
const rulesInPlay = (s: Shared) => s.g?.rules ?? null;
/** Rules from another phone or storage, checked again (a damaged one can't break the game). */
const checked = (g: Game): Game => (g.rules ? { ...g, rules: cleanClash(g.rules) } : g);
/** A new game with these rules (the classic game keeps its shape: no rules in it). */
const gameWith = (players: number, rules: typeof CLASSIC_CLASH) => newGame(players, undefined, isClassic(rules) ? undefined : rules);

/** Color Clash: every player on their own phone, their hand at the bottom. */
export default function ColorClash() {
  const { state, set, room, isHost, myId } = useShared<Shared>('clash', { g: null, seats: [] }, rulesInPlay, CAP);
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
    const chosen = (picked ?? people.slice(0, MAX_PLAYERS).map((m) => m.id)).filter((id) => people.some((m) => m.id === id));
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
            <Tap key={m.id} className={`pick-chip${chosen.includes(m.id) ? ' selected' : ''}${m.online ? '' : ' offline'}`} style={{ '--chip': m.color } as CSSProperties} onClick={() => toggle(m.id)}>
              <span className="pick-chip-avatar">
                <Avatar name={m.name} color={m.color} photo={m.photo} />
              </span>
              <span className="pick-chip-name">{m.name}</span>
            </Tap>
          ))}
        </div>
        <RulesPanel setup={setup} onChange={setSetup} />
        <OldPhones members={room.members} cap={CAP} custom={!isClassic(allowedClash(setup.rules, may))} />
        <div className="sticky-action">
          <BigButton
            size="xl"
            disabled={seats.length < MIN_PLAYERS}
            onClick={() => {
              // Premium is checked as the game starts: without it, or with an older app in the room, the classic game.
              const rules = outdated(room.members, CAP).length ? CLASSIC_CLASH : allowedClash(setup.rules, may);
              const games = may('color-clash.tournament') ? setup.tour : 0;
              set({ g: gameWith(seats.length, rules), seats, ...(games ? { tour: newTour(games, seats.length) } : {}) });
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
      act={(next) => set((s) => (s.g ? { ...s, g: next(checked(s.g)) } : s))}
      onNewGame={() => set((s) => ({ ...s, g: null, tour: undefined }))}
      tour={state.tour ? (cleanTour(state.tour, state.seats.length) ?? undefined) : undefined}
      // A tournament goes on with the next game: Premium, the rules and the room checked again.
      onNextGame={() =>
        set((s) => {
          const owned = getEntitlements();
          const before = s.g && s.tour ? cleanTour(s.tour, s.seats.length) : null;
          if (!s.g || !before || !unlocked('color-clash.tournament', owned)) return { ...s, g: null, tour: undefined };
          const next = addGame(before, s.g.hands.map((_, i) => (i === s.g!.winner ? 1 : 0)));
          if (tourOver(next)) return { ...s, g: null, tour: undefined };
          const rules = outdated(room.members, CAP).length ? CLASSIC_CLASH : allowedClash(s.g.rules ?? CLASSIC_CLASH, (id) => unlocked(id, owned));
          return { ...s, g: gameWith(s.seats.length, rules), tour: next };
        })
      }
    />
  );
}

function Table({
  g,
  seats,
  me,
  photoOf,
  isHost,
  act,
  onNewGame,
  tour: before,
  onNextGame,
}: {
  g: Game;
  seats: Seat[];
  me: number;
  photoOf: (id: string) => string | undefined;
  isHost: boolean;
  act: (next: (g: Game) => Game) => void;
  onNewGame: () => void;
  tour?: Tour;
  onNextGame: () => void;
}) {
  const [wild, setWild] = useState<Card | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [browse, setBrowse] = useState(false);
  const [sorted, toggleSort] = useSortedHand();
  const table = useRef<HTMLDivElement>(null);
  const [felt, feltBox] = useBox<HTMLDivElement>();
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
  /** Play it on your turn, or throw it in out of turn. */
  const playOrJump = (x: Game, id: number, color?: Color) => (x.turn === me ? play(x, me, id, color) : jumpIn(x, me, id, color));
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
    const seatDeck = (i: number) => (i === me ? document.querySelector('.cc-hand') : box.querySelector(`[data-seat="${i}"] .cc-seat-deck`));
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
          const to = seatDeck(e.by)?.getBoundingClientRect();
          if (deck && to) delay = flyBacks(deck.getBoundingClientRect(), to, e.n, delay);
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

  // The tournament with this game counted (stored once the next game is dealt).
  const after = before && g.winner != null ? addGame(before, g.hands.map((_, i) => (i === g.winner ? 1 : 0))) : null;
  if (g.winner != null) {
    return (
      <div className="bd">
        <EndMark />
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
        {after && <Standings names={seats.map((s) => s.name)} score={after.score} best="high" played={after.played} games={after.games} unit={(n) => (n === 1 ? t('1 win') : t('{n} wins', { n }))} />}
        {isHost && (
          <div className="sticky-action">
            {after && !tourOver(after) ? (
              <BigButton size="xl" onClick={onNextGame}>
                {t('Next game')}
              </BigButton>
            ) : (
              <BigButton size="xl" onClick={onNewGame}>
                {t('New game')}
              </BigButton>
            )}
          </div>
        )}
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
    act((x) => playOrJump(x, c.id));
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
      return act((x) => take(x, me));
    }
    if (g.drawn != null) return;
    buzz(10);
    setSel(null);
    act((x) => draw(x, me));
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
        <div className={`cc-felt ${g.color}`} ref={felt} aria-hidden>
          {/* Which way play goes round the table (with two it makes no difference). */}
          {seats.length > 2 && feltBox.w > 0 && <TurnArrows key={g.dir} dir={g.dir} width={feltBox.w} height={feltBox.h} />}
        </div>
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
          {[...(g.rules.mode === 'chaos' ? [t('Chaos: +2 and +4 answer each other')] : g.rules.mode === 'reverse' ? [t('Reverse: the next number down goes on too')] : []), ...(g.rules.jumpIn ? [t('Dazwischen werfen')] : [])].join(' · ')}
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
              act((x) => callLast(x, me));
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
          <button type="button" className="cc-pass" onClick={() => act((x) => pass(x, me))}>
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
          width={Math.round((hand.length <= 7 ? 96 : hand.length <= 10 ? 86 : hand.length <= 14 ? 74 : 64) * tall)}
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
                act((x) => playOrJump(x, card.id, c));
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
 *  see who drew, and how many). Returns when the next one may start. */
function flyBacks(from: DOMRect, to: DOMRect, n: number, delay: number) {
  if (reducedMotion()) return delay;
  const shown = Math.min(n, 8);
  const gap = n > 4 ? 70 : 110;
  for (let k = 0; k < shown; k++) {
    const el = document.createElement('i');
    el.className = 'cc-back cc-fly';
    Object.assign(el.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
    document.body.appendChild(el);
    const dx = to.left + to.width / 2 - (from.left + from.width / 2) + (k - (shown - 1) / 2) * 6;
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const s = Math.max(0.3, Math.min(1, (to.width / from.width) * 0.6));
    const a = el.animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(${dx > 0 ? 8 : -8}deg)`, opacity: 1, offset: 0.85 },
        { transform: `translate(${dx}px, ${dy}px) scale(${s * 0.9})`, opacity: 0 },
      ],
      { duration: 460, delay: delay + k * gap, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)', fill: 'backwards' },
    );
    a.onfinish = a.oncancel = () => el.remove();
  }
  return delay + shown * gap;
}

/**
 * Backs fly from the deck onto your new cards, one after another, and turn over where they land:
 * the back turns edge-on, the card turns up from edge-on (the others in the hand make room meanwhile).
 */
function flyInto(from: DOMRect, cards: HTMLElement[], delay: number) {
  if (reducedMotion()) return delay;
  const FLY = 460;
  const TURN = 150;
  const gap = cards.length > 4 ? 120 : 170;
  cards.forEach((card, k) => {
    const to = card.getBoundingClientRect();
    const el = document.createElement('i');
    el.className = 'cc-back cc-fly';
    Object.assign(el.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
    document.body.appendChild(el);
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const s = to.width / from.width;
    const start = delay + k * gap;
    const a = el.animate(
      [
        { transform: 'translate(0, 0) scale(1, 1)' },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 30}px) scale(${(1 + s) / 2}, ${(1 + s) / 2})`, offset: 0.45 },
        { transform: `translate(${dx}px, ${dy}px) scale(${s}, ${s})`, offset: FLY / (FLY + TURN) },
        { transform: `translate(${dx}px, ${dy}px) scale(0, ${s})` },
      ],
      { duration: FLY + TURN, delay: start, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'backwards' },
    );
    a.onfinish = a.oncancel = () => el.remove();
    // Individual properties: they add to the card's own place in the fan instead of replacing it.
    card.animate([{ opacity: 0 }, { opacity: 0 }], { duration: FLY + TURN, delay: start, fill: 'backwards' });
    card.animate([{ scale: '0 1' }, { scale: '1 1' }], { duration: TURN, delay: start + FLY + TURN, easing: 'ease-out', fill: 'backwards' });
  });
  return delay + cards.length * gap;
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
 * Which way play goes: two arrows following the rim of the table, one on each side, pointing round
 * the way the turn passes (clockwise: from you to the player on your left). Turned round, they turn.
 */
function TurnArrows({ dir, width, height }: { dir: 1 | -1; width: number; height: number }) {
  const cx = width / 2;
  const cy = height / 2;
  const rx = cx - 12;
  const ry = cy - 12;
  const at = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as const;
  };
  // An arc of the rim, about 40° long, ending in a head where play goes.
  const arrow = (mid: number) => {
    const from = mid - 20 * dir;
    const to = mid + 20 * dir;
    const pts: string[] = [];
    for (let k = 0; k <= 16; k++) pts.push(at(from + ((to - from) * k) / 16).map((v) => v.toFixed(1)).join(' '));
    const [x, y] = at(to);
    const [px, py] = at(to - 3 * dir);
    const len = Math.hypot(x - px, y - py) || 1;
    const ux = (x - px) / len;
    const uy = (y - py) / len;
    const p = (a: number, b: number) => `${a.toFixed(1)} ${b.toFixed(1)}`;
    const head = `M${p(x + ux * 7, y + uy * 7)}L${p(x - uy * 5, y + ux * 5)}L${p(x + uy * 5, y - ux * 5)}Z`;
    return (
      <g key={mid}>
        <path className="cc-turn-arc" d={`M${pts.join('L')}`} />
        <path className="cc-turn-head" d={head} />
      </g>
    );
  };
  return (
    <svg className="cc-turn" width={width} height={height} aria-hidden>
      {arrow(180)}
      {arrow(0)}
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
