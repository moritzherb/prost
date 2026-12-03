import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useCrewButton, useYourTurn } from '../../lib/turn';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import { CardFace } from '../../components/PlayingCard';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { cardName, rankLabel, type Card } from '../../lib/cards';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { recordLoss } from '../../lib/stats';
import { useShared } from '../../net/shared';
import { useApp } from '../../state/AppState';
import { layRing, type Slot } from '../kings-cup/ring';
import { call, draw, JACK, loserValues, lowestClaim, MAX_PLAYERS, MIN_PLAYERS, newGame, options, play, same, type ArschRules, type Entry, type Game } from './logic';
import { allowedArsch, CLASSIC_ARSCH, cleanArsch, isClassic } from './premium';
import RulesPanel, { cleanSetup, loserText } from './RulesPanel';
import { OldPhones, Standings, useMay, useStored } from '../../premium/RulesBits';
import { outdated } from '../../net/protocol';
import { unlocked } from '../../premium/catalog';
import { getEntitlements } from '../../premium/store';
import { addGame, cleanTour, newTour, tourOver, type Tour } from '../../premium/tournament';
import Finished from '../../components/Finished';

interface Seat {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

interface Shared {
  g: Game | null;
  seats: Seat[];
  /** Where the circle's cards lie (the same on every phone). */
  slots: Slot[];
  /** Premium: a tournament over several games (the losses before the game in play). */
  tour?: Tour;
}

/** The rules a guest's move must leave as they are (the host checks, net/shared.ts). */
const rulesInPlay = (s: Shared) => s.g?.rules ?? null;

/** Rules from another phone or storage, checked again (a damaged one can't break the game). */
const checked = (g: Game): Game => (g.rules ? { ...g, rules: cleanArsch(g.rules) } : g);
/** A new game with these rules (the classic game keeps its shape: no rules in it). */
const gameWith = (players: number, rules: ArschRules) => {
  const g = newGame(players, Math.floor(Math.random() * players));
  return isClassic(rules) ? g : { ...g, rules };
};
/** Tournament: a loss for the Asshole. */
const lossesOf = (g: Game) => g.hands.map((_, i) => (i === g.loser ? 1 : 0));

const VALUES = [7, 8, 9, 10, 11, 12, 13, 14];
/** A card taken from the circle lifts off (CSS .ar-taking) before it's in your hand. */
const TAKE_MS = 240;
/** Your sips after a card is turned over: once it has turned (the CSS .ar-reveal-inner turns at 1.25s, for 0.6s). */
const SIP_AFTER_TURN_MS = 2100;

/** Arschloch: lie about your cards; every player on their own phone. */
export default function Arschloch() {
  const { state, set, room, isHost, myId } = useShared<Shared>('ar', { g: null, seats: [], slots: [] }, rulesInPlay);
  const known = useApp().knows('arschloch');
  // Everyone in the room: a phone that's locked for a moment still plays.
  const people = room.members;
  const [picked, setPicked] = useState<string[] | null>(null);
  const [setup, setSetup] = useStored('arschloch:setup', cleanSetup);
  const may = useMay();
  // Once per new state (a fresh object every render would re-run the table's effects).
  const game = useMemo(() => state.g && checked(state.g), [state.g]);
  const tour = state.tour && state.g ? (cleanTour(state.tour, state.g.hands.length) ?? undefined) : undefined;
  // Setting up: new players join the room (its code is in the crew sheet).
  useCrewButton((!state.g || state.seats.length < MIN_PLAYERS) && isHost ? 'room' : null);

  /* ---------- Lobby ---------- */
  if (!state.g || state.seats.length < MIN_PLAYERS) {
    if (!isHost) {
      const host = room.members.find((m) => m.host);
      return (
        <div className="bd">
          <div className="connecting">
            <div className="connecting-emoji">💩</div>
            <h2 className="bd-title">{t('Asshole')}</h2>
            <p className="lead">{host ? t('Waiting for {name} to lay out the circle…', { name: host.name }) : t('Waiting for the host to start…')}</p>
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
          <span className="kicker">{t('2 to 8 players, 32 cards')}</span>
          <h2 className="bd-title big">{t('Asshole')}</h2>
          {!known && <p className="lead">{t('Each player on their own phone. Lie about your cards, catch the liars, and don’t end up with all four Jacks.')}</p>}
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
        {!known && <p className="fine-print">{t('The order of the room is the order at the table. Everyone else in the room watches.')}</p>}
        <RulesPanel setup={setup} onChange={setSetup} />
        <OldPhones members={room.members} custom={!isClassic(allowedArsch(setup.rules, may))} />
        <div className="sticky-action">
          <BigButton
            size="xl"
            disabled={seats.length < MIN_PLAYERS}
            onClick={() => {
              // Premium is checked as the game starts: without it, the classic game.
              // A phone with an older app would play the classic rules: then the classic game for everyone.
              const rules = outdated(room.members).length ? CLASSIC_ARSCH : allowedArsch(setup.rules, may);
              const games = may('arschloch.tournament') ? setup.tour : 0;
              set({ g: gameWith(seats.length, rules), seats, slots: layRing(32), ...(games ? { tour: newTour(games, seats.length) } : {}) });
            }}
          >
            {seats.length < MIN_PLAYERS ? t('At least 2 players') : t('Lay out the circle')}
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
      slots={state.slots}
      tour={tour}
      photoOf={photoOf}
      me={me}
      isHost={isHost}
      connected={isHost || room.status === 'open'}
      act={(next) => set((s) => (s.g ? { ...s, g: next(checked(s.g)) } : s))}
      onNewGame={() => set((s) => ({ ...s, g: null, tour: undefined }))}
      // A tournament goes on with the next game: Premium and the rules checked again.
      onNextGame={() =>
        set((s) => {
          const owned = getEntitlements();
          const before = s.g && s.tour ? cleanTour(s.tour, s.g.hands.length) : null;
          if (!s.g || !before || !unlocked('arschloch.tournament', owned)) return { ...s, g: null, tour: undefined };
          const next = addGame(before, lossesOf(s.g));
          if (tourOver(next)) return { ...s, g: null, tour: undefined };
          const rules = outdated(room.members).length ? CLASSIC_ARSCH : allowedArsch(s.g.rules ?? CLASSIC_ARSCH, (id) => unlocked(id, owned));
          return { ...s, g: gameWith(s.seats.length, rules), slots: layRing(32), tour: next };
        })
      }
    />
  );
}

const rank = (v: number) => rankLabel(v);

function Table({
  g,
  seats,
  slots,
  photoOf,
  me,
  isHost,
  connected,
  act,
  onNewGame,
  onNextGame,
  tour,
}: {
  g: Game;
  seats: Seat[];
  slots: Slot[];
  tour?: Tour;
  onNextGame: () => void;
  photoOf: (id: string) => string | undefined;
  me: number;
  isHost: boolean;
  connected: boolean;
  act: (next: (g: Game) => Game) => void;
  onNewGame: () => void;
}) {
  const hand = me >= 0 ? g.hands[me] : [];
  const o = me >= 0 ? options(g, me) : { call: false, draw: false, play: false, mustCall: false };
  const myTurn = me >= 0 && g.phase === 'play' && g.turn === me;
  useYourTurn(myTurn);
  const low = lowestClaim(g);
  const top = g.pile.at(-1);
  const [sel, setSel] = useState<Card | null>(null);
  const [taking, setTaking] = useState<number | null>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const seatsRef = useRef<HTMLDivElement>(null);
  const [lift, setLift] = useState<string | undefined>(undefined);
  const [claim, setClaim] = useState<number | null>(null);
  const [reveal, setReveal] = useState<{ id: string; e: Extract<Entry, { k: 'call' }> } | null>(null);
  // While the magnifying glass looks the card over, the status doesn't give the result away yet.
  const [suspense, setSuspense] = useState(false);
  // Before the screen is drawn (a layout effect): the taker's new cards never show for a frame
  // before the glass has looked the card over.
  useLayoutEffect(() => {
    if (!reveal) return;
    setSuspense(true);
    const timer = window.setTimeout(() => setSuspense(false), SIP_AFTER_TURN_MS);
    return () => window.clearTimeout(timer);
  }, [reveal]);
  const [sip, setSip] = useState<{ id: number; text: string } | null>(null);
  const sipTimer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(sipTimer.current), []);

  // A new state clears the selection.
  const key = JSON.stringify([hand, g.turn, g.log.length, g.pile.length]);
  useEffect(() => {
    setSel(null);
    setClaim(null);
  }, [key]);

  // What just happened, on every phone: a card turned over (big, for a moment) and your own sips.
  // Read before the new state is drawn (a layout effect), so a card being turned over hides the
  // cards it brings from the first frame on.
  const seen = useRef<number | null>(null);
  useLayoutEffect(() => {
    // The first state this phone sees (opening the game, a reload): nothing to show yet.
    if (seen.current === null || g.seq < seen.current) {
      seen.current = g.seq;
      return;
    }
    const fresh = g.log.filter((e) => e.n > seen.current!);
    seen.current = g.seq;
    if (!fresh.length) return;
    const turned = fresh.find((e): e is Extract<Entry, { k: 'call' }> => e.k === 'call');
    if (turned) {
      setReveal({ id: String(turned.n), e: turned });
      sfx.pop();
    }
    if (me < 0) return;
    let text = '';
    for (const e of fresh) {
      if (e.k === 'lose' && e.by === me) {
        text = t('You’re the Asshole');
        recordLoss('arschloch');
      } else if (e.k === 'lose') celebrate();
    }
    if (text) {
      const show = () => {
        setSip({ id: Date.now(), text });
        buzz([40, 30, 40]);
      };
      // A card turned over: your sips only once you've seen what it was (after the magnifying
      // glass, when it has turned).
      window.clearTimeout(sipTimer.current);
      if (turned) sipTimer.current = window.setTimeout(show, SIP_AFTER_TURN_MS);
      else show();
    }
  }, [g.seq, g.log, me]);
  useEffect(() => {
    if (!sip) return;
    const timer = window.setTimeout(() => setSip(null), 1800);
    return () => window.clearTimeout(timer);
  }, [sip]);
  useEffect(() => {
    if (myTurn) buzz([60, 40, 60]);
  }, [myTurn]);

  const lifted = myTurn && !(suspense && reveal) && o.play && !!sel;
  // A card picked: the circle moves up and shrinks to sit midway between the players and the card
  // (measured by layout offsets, which leave out the transforms that animate).
  useLayoutEffect(() => {
    const ring = ringRef.current;
    const seats = seatsRef.current;
    const pick = document.querySelector<HTMLElement>('.ar-pick');
    if (!lifted || !ring || !seats || !pick) return setLift(undefined);
    const top = (el: HTMLElement) => (el.offsetParent?.getBoundingClientRect().top ?? 0) + el.offsetTop;
    const from = top(seats) + seats.offsetHeight + 10;
    const to = top(pick) - 10;
    const h = ring.offsetHeight;
    // How far the circle's cards (turned, on its edge) reach, in the circle's own units.
    const box = ring.getBoundingClientRect();
    const k = box.height / h;
    let lo = 0;
    let hi = h;
    for (const slot of ring.querySelectorAll('.kc-slot')) {
      const r = slot.getBoundingClientRect();
      lo = Math.min(lo, (r.top - box.top) / k);
      hi = Math.max(hi, (r.bottom - box.top) / k);
    }
    // Not smaller than 3/4: if it can't fit, its top stays under the players and the picked card covers its foot.
    const scale = Math.min(1, Math.max(0.75, (to - from) / (hi - lo)));
    const mid = Math.max((from + to) / 2, from + ((hi - lo) * scale) / 2) - ((lo + hi) / 2 - h / 2) * scale;
    setLift(`translateY(${mid - (top(ring) + h / 2)}px) scale(${scale})`);
  }, [lifted]);

  if (g.phase === 'over')
    return (
      <>
        <Over g={g} seats={seats} photoOf={photoOf} me={me} isHost={isHost} onNewGame={onNewGame} onNextGame={onNextGame} tour={tour} />
        {/* The card that brought the last Jack, turned over big on top of the end. */}
        {reveal && <Reveal key={reveal.id} e={reveal.e} seats={seats} onClose={suspense ? undefined : () => setReveal(null)} />}
        {sip && (
          <span key={sip.id} ref={onTurnedCard} className="as-sip" aria-live="polite">
            {sip.text}
          </span>
        )}
      </>
    );

  const chosenClaim = claim ?? (sel && sel.value >= low ? sel.value : null);
  // While a card is being turned over, nothing tells who takes the pile yet: not whose turn it is,
  // not the cards in hand (the taker's count from before the pile), not your buttons.
  const hiding = suspense && reveal ? reveal.e : null;
  const quadsAfter = hiding ? g.log.filter((e) => e.n > hiding.n && e.k === 'quad' && e.by === hiding.taker).length : 0;
  const countOf = (i: number) => (hiding && i === hiding.taker ? g.hands[i].length - hiding.cards + 4 * quadsAfter : g.hands[i].length);
  const up = myTurn && !hiding;
  let headline: string;
  if (hiding) headline = t('Turning it over…');
  else if (!myTurn) headline = t('{name}’s turn', { name: seats[g.turn]?.name ?? '' });
  else if (o.mustCall) headline = t('Nothing to play: turn it over');
  else if (o.draw) headline = o.call ? t('Believe it and draw, or turn it over') : t('Draw a card from the circle');
  else if (o.call) headline = t('Believe it and play, or turn it over');
  else headline = t('Lay a card down and say what it is');


  return (
    <div className="ar fill">
      <div className={`ar-status${up ? ' mine' : ''}`}>
        <span className="ar-status-text">{headline}</span>
        {g.rules && (
          <span className="ar-rules">
            {t('{cards} make the Asshole', { cards: loserText(g.rules) })}
            {g.rules.mode === 'nomercy' ? ` · ${t('No Mercy')}` : g.rules.mode === 'double' ? ` · ${t('Double Trouble')}` : ''}
          </span>
        )}
      </div>

      <div ref={seatsRef} className="as-seats ar-seats">
        {seats.map((s, i) => (
          <span key={s.id} className={`as-seat${g.turn === i && !hiding ? ' turn' : ''}`} style={{ '--chip': s.color } as CSSProperties}>
            <span className="as-seat-avatar">
              <Avatar name={s.name} color={s.color} photo={photoOf(s.id)} />
            </span>
            <span className="as-seat-name">{i === me ? t('You') : s.name}</span>
            <span className="as-seat-sub">🂠 {countOf(i)}</span>
          </span>
        ))}
      </div>

      <div className="ar-table">
        <div ref={ringRef} className="ar-ring" style={lift ? { transform: lift } : undefined}>
          <div className="kc-slots">
            {slots.map((slot, i) =>
              g.ring[i] ? (
                <button
                  key={i}
                  type="button"
                  className={`kc-slot${o.draw ? ' ar-pickable' : ''}${taking === i ? ' ar-taking' : ''}`}
                  style={{ left: `${slot.x}%`, top: `${slot.y}%`, '--rot': `${slot.rot}deg` } as CSSProperties}
                  disabled={!o.draw || !connected || taking !== null}
                  aria-label={t('Face-down card')}
                  onClick={() => {
                    sfx.pop();
                    buzz(12);
                    // Lifted off the table first (CSS .ar-taking), then into your hand.
                    setTaking(i);
                    window.setTimeout(() => {
                      setTaking(null);
                      act((x) => draw(x, me, i));
                    }, TAKE_MS);
                  }}
                />
              ) : null,
            )}
          </div>
          <div className="ar-pile">
            {g.pile.length > 0 ? (
              <span className="ar-pile-stack" key={g.pile.length} style={{ '--n': Math.min(5, g.pile.length) } as CSSProperties}>
                {Array.from({ length: Math.min(5, g.pile.length) }, (_, i) => (
                  <span key={i} className="ar-pile-card" style={{ '--i': i } as CSSProperties} />
                ))}
              </span>
            ) : (
              <span className="ar-pile-empty">{t('Pile')}</span>
            )}
            {top && (
              <span className="ar-claim" key={`${g.pile.length}:${top.claim}`}>
                <strong>{rank(top.claim)}</strong>
                <small>{seats[top.by]?.name}</small>
              </span>
            )}
            {g.burned.length > 0 && <span className="ar-burned">{t('Out: {ranks}', { ranks: g.burned.map((b) => `4×${rank(b.value)}`).join(' ') })}</span>}
          </div>
        </div>
      </div>

      {/* Your hand, held fanned out; always the same room, however many cards. */}
      <div className="ar-hand">
        {me >= 0 && hand.length > 0 ? (
          <div className={`ar-hand-cards${reveal && reveal.e.taker === me ? ' hidden' : ''}`}>
            <FanHand cards={hand} selected={sel} onTap={up && o.play ? (c) => setSel(sel && same(sel, c) ? null : c) : undefined} />
          </div>
        ) : me >= 0 ? (
          <p className="ar-hint">{myTurn && o.draw ? t('Tap a card in the circle. Only you get to see it.') : t('No cards in your hand: next turn you draw from the circle.')}</p>
        ) : null}
      </div>

      <div className="ar-actions">
        {up && !connected ? (
          <BigButton variant="glass" disabled>
            {t('Reconnecting…')}
          </BigButton>
        ) : up ? (
          <div className="pl-action-row">
            {o.play && (
              <BigButton disabled={!sel || chosenClaim == null} onClick={() => sel && chosenClaim != null && act((x) => play(x, me, sel, chosenClaim))}>
                {!sel ? t('Pick a card') : chosenClaim == null ? t('Say what it is') : t('Lay down as {rank}', { rank: rank(chosenClaim) })}
              </BigButton>
            )}
            {o.call && (
              <BigButton variant="danger" className={o.play ? 'as-pass' : ''} onClick={() => act((x) => call(x, me))}>
                {t('Liar')}
              </BigButton>
            )}
          </div>
        ) : null}
      </div>

      {/* The card picked to lay down, big over the table, with what to say. Nothing else moves. */}
      {up && o.play && sel && (
        <div className="ar-pick" key={`${sel.value}${sel.suit}`}>
          <span className="ar-pick-card">
            <CardFace card={sel} />
          </span>
          <div className="ar-claims" role="radiogroup" aria-label={t('Say what it is')}>
            {VALUES.map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={chosenClaim === v}
                className={`ar-claim-btn${chosenClaim === v ? ' active' : ''}${v === sel.value ? ' true' : ''}`}
                disabled={v < low}
                onClick={() => {
                  setClaim(v);
                  buzz(8);
                }}
              >
                {rank(v)}
              </button>
            ))}
          </div>
        </div>
      )}
      {/* Outside the circle: it's moved, and a fixed overlay inside it would sit on the circle. */}
      {reveal && <Reveal key={reveal.id} e={reveal.e} seats={seats} onClose={suspense ? undefined : () => setReveal(null)} />}
      {sip && (
        <span key={sip.id} ref={onTurnedCard} className="as-sip" aria-live="polite">
          {sip.text}
        </span>
      )}
    </div>
  );
}

/** Sips after a card is turned over show right on the middle of that card, while it's there. */
function onTurnedCard(el: HTMLElement | null) {
  const card = el && document.querySelector('.ar-reveal-card');
  if (!el || !card) return;
  const r = card.getBoundingClientRect();
  el.style.left = `${r.left + r.width / 2}px`;
  el.style.top = `${r.top + r.height / 2}px`;
}

/**
 * Your hand, held like real cards: fanned out round a point below, the outer cards lower and
 * turned out. The more cards, the closer together; the picked one stands out a little.
 */
function FanHand({ cards, selected, onTap }: { cards: Card[]; selected: Card | null; onTap?: (c: Card) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 340, h: 150 });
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
  const LIFT = 22;
  const ch = Math.max(60, box.h - LIFT - 8);
  const cw = ch / 1.4;
  // The point the cards turn round, below the hand.
  const radius = ch * 2.4;
  // Spread: a few degrees per card, never wider than the screen.
  const fit = 2 * Math.asin(Math.min(1, Math.max(0, (box.w / 2 - cw / 2 - 6) / radius)));
  const total = Math.min(n > 1 ? (n - 1) * 0.16 : 0, 1.25, fit);
  const step = n > 1 ? total / (n - 1) : 0;
  return (
    <div ref={ref} className="ar-fan">
      {cards.map((c, i) => {
        const angle = (i - (n - 1) / 2) * step;
        const sel = !!selected && same(selected, c);
        return (
          <button
            key={`${c.value}${c.suit}`}
            type="button"
            className={`ar-fan-card${sel ? ' selected' : ''}`}
            style={
              {
                '--cw': `${cw}px`,
                left: (box.w - cw) / 2,
                top: box.h - ch - 4,
                transformOrigin: `50% ${radius}px`,
                transform: `rotate(${angle}rad) translateY(${sel ? -LIFT : 0}px)`,
                zIndex: i + 1,
              } as CSSProperties
            }
            disabled={!onTap}
            onClick={() => onTap?.(c)}
            aria-label={cardName(c)}
          >
            <CardFace card={c} />
          </button>
        );
      })}
    </div>
  );
}

/**
 * The turned-over card, big on everyone's phone: a magnifying glass looks it over, then it turns,
 * with what was said, what it was, and who takes the pile.
 */
/** Tapped away only once the card has turned (`onClose` missing until then). */
function Reveal({ e, seats, onClose }: { e: Extract<Entry, { k: 'call' }>; seats: Seat[]; onClose?: () => void }) {
  return (
    <button type="button" className={`ar-reveal${e.lied ? ' lied' : ' true'}`} role="status" aria-label={t('Close')} onClick={onClose}>
      <span className="ar-reveal-card">
        <span className="ar-reveal-inner">
          <span className="pcard-face pcard-back" />
          <CardFace card={e.card} />
        </span>
        <span className="ar-lens" aria-hidden>
          <svg viewBox="0 0 100 100">
            <path className="ar-lens-handle" d="M62 62L90 90" />
            <circle className="ar-lens-glass" cx="40" cy="40" r="27" />
            <path className="ar-lens-shine" d="M24 33a17 17 0 0 1 12-12" />
            <circle className="ar-lens-rim" cx="40" cy="40" r="27" />
          </svg>
        </span>
      </span>
      <span className="ar-reveal-stamp">{e.lied ? t('Lie') : t('True')}</span>
      <span className="ar-reveal-text">
        {t('Said {claim}', { claim: rank(e.claim) })} · {t('{name} takes the pile', { name: seats[e.taker]?.name ?? '' })}
      </span>
      <span className="ar-reveal-hint">{t('Tap to go on')}</span>
    </button>
  );
}

function Over({
  g,
  seats,
  photoOf,
  me,
  isHost,
  onNewGame,
  onNextGame,
  tour: before,
}: {
  g: Game;
  seats: Seat[];
  photoOf: (id: string) => string | undefined;
  me: number;
  isHost: boolean;
  onNewGame: () => void;
  onNextGame: () => void;
  tour?: Tour;
}) {
  const loser = seats[g.loser ?? 0];
  const classic = !g.rules || isClassic(g.rules);
  // The cards that made the Asshole (the Jacks in the classic game).
  const losers = loserValues(g.rules);
  const jacks = g.hands[g.loser ?? 0].filter((c) => (classic ? c.value === JACK : losers.includes(c.value)));
  // The tournament with this game counted (stored once the next game starts).
  const tour = before && addGame(before, lossesOf(g));
  const reveal = [...g.log].reverse().find((e): e is Extract<Entry, { k: 'call' }> => e.k === 'call');
  return (
    <div className="bd ar-over">
      <Finished game="arschloch" end />
      <div className="bd-head center">
        <span className="kicker">{t('Game over')}</span>
        <span className="ar-over-avatar" style={{ '--chip': loser?.color } as CSSProperties}>
          <Avatar name={loser?.name ?? ''} color={loser?.color} photo={loser ? photoOf(loser.id) : undefined} />
        </span>
        <h2 className="bd-title big">{g.loser === me ? t('You’re the Asshole') : t('{name} is the Asshole', { name: loser?.name ?? '' })}</h2>
        <p className="lead">{classic ? t('All four Jacks. Empty your glass') : t('{cards}. The game is over.', { cards: loserText(g.rules!) })}</p>
        {classic && reveal && <p className="fine-print">{reveal.lied ? t('Caught lying, and the pile held the last Jack.') : t('Turned over the truth, and the pile held the last Jack.')}</p>}
      </div>
      <div className="ar-jacks">
        {jacks.map((c) => (
          <span key={`${c.value}${c.suit}`} className="ar-jack">
            <CardFace card={c} />
          </span>
        ))}
      </div>
      {tour && <Standings names={seats.map((s) => s.name)} score={tour.score} best="low" played={tour.played} games={tour.games} unit={(n) => (n === 1 ? t('1 loss') : t('{n} losses', { n }))} />}
      <div className="sticky-action">
        {isHost ? (
          tour && !tourOver(tour) ? (
            <BigButton size="xl" onClick={onNextGame}>
              {t('Next game')}
            </BigButton>
          ) : (
            <BigButton size="xl" onClick={onNewGame}>
              {t('Play again')}
            </BigButton>
          )
        ) : (
          <p className="fine-print">{t('The host starts the next game.')}</p>
        )}
      </div>
    </div>
  );
}

