import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import BigButton from '../../components/BigButton';
import { CardFace } from '../../components/PlayingCard';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { rankLabel, type Card } from '../../lib/cards';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { shake } from '../../lib/cardFly';
import { pick } from '../../lib/random';
import { useCrewButton, useYourTurn } from '../../lib/turn';
import { useApp, type Player } from '../../state/AppState';
import type { GameProps } from '../types';
import { draw, fitsDown, newGame, nextRound, place, slotFor, swapsJack, takeDiscard, toss, usable, type Game, type Who } from './logic';
import { allowedTrash, CLASSIC_TRASH, isClassic, type TrashRules } from './premium';
import RulesPanel, { cleanSetup } from './RulesPanel';
import { Standings, useStored } from '../../premium/RulesBits';
import { unlocked } from '../../premium/catalog';
import { getEntitlements } from '../../premium/store';
import { addGame, newTour, tourOver, type Tour } from '../../premium/tournament';
import { outdated, ROOM_CAPS } from '../../net/protocol';
import type { Member } from '../../net/protocol';
import Finished from '../../components/Finished';
import Avatar from '../../components/Avatar';
import { fitCards, useBox } from '../../lib/useBox';
import { useCardDrag } from '../../lib/useCardDrag';

const SLOT_LABELS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
/** How long the card in play takes to glide in: a little longer the further it comes from. */
const flyMs = (distance: number) => Math.round(Math.min(650, 380 + distance * 0.45));
/** A card that's no use at all goes onto the discard pile by itself after this long. */
const AUTO_TOSS_MS = 800;

/**
 * What the held card is good for: its own face-down slot, any face-down slot (a Jack), swapping out
 * a Jack that lies in its slot, or nothing (onto the discard pile).
 */
function kindOf(g: Game | null) {
  const hand = g?.hand;
  if (!g || !hand || g.phase !== 'place') return null;
  if (fitsDown(g, g.turn, hand)) return slotFor(hand, g.rules) === 'wild' ? 'wild' : 'place';
  return swapsJack(g, g.turn, hand) ? 'swap' : 'toss';
}

export default function Trash({ players, exit }: GameProps) {
  const known = useApp().knows('trash');
  const [pair, setPair] = useState<string[]>(() => players.slice(0, 2).map((p) => p.id));
  const [dealer, setDealer] = useState<Who>(() => pick([0, 1] as Who[]));
  const [g, setG] = useState<Game | null>(null);
  const [setup, setSetup] = useStored('trash:setup', cleanSetup);
  const [tour, setTour] = useState<Tour | null>(null);
  const two = pair.map((id) => players.find((p) => p.id === id)).filter((p): p is Player => !!p);
  useCrewButton(!g || two.length < 2 ? 'crew' : null);

  /* ---------- Setup ---------- */
  if (!g || two.length < 2) {
    const toggle = (id: string) => setPair((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-2)));
    return (
      <div className="bd">
        <div className="bd-head">
          <h2 className="bd-title">{players.length > 2 ? t('Who plays?') : t('Who deals first?')}</h2>
          {!known && <p className="lead">{t('A duel for two. Put the phone between you: the top half is for the player opposite.')}</p>}
        </div>
        {players.length > 2 && (
          <div className="pick-grid">
            {players.map((p) => (
              <Tap
                key={p.id}
                className={`pick-chip${pair.includes(p.id) ? ' selected' : ''}`}
                style={{ '--chip': p.color } as CSSProperties}
                onClick={() => toggle(p.id)}
              >
                <span className="pick-chip-avatar"><Avatar name={p.name} color={p.color} photo={p.photo} /></span>
                <span className="pick-chip-name">{p.name}</span>
              </Tap>
            ))}
          </div>
        )}
        {/* Always there once two have to be picked, hidden until they are: the screen is centred, and a block
            coming in would move everything above it. */}
        {(players.length > 2 || two.length === 2) && (
          <div className="trash-deal" style={two.length === 2 ? undefined : { visibility: 'hidden' }} aria-hidden={two.length !== 2}>
            {players.length > 2 && <h3 className="section-title">{t('Who deals first?')}</h3>}
            <div className="seg two">
              {(two.length === 2 ? two : players.slice(0, 2)).map((p, i) => (
                <button key={p.id} type="button" tabIndex={two.length === 2 ? undefined : -1} className={`seg-btn${dealer === i ? ' active' : ''}`} onClick={() => setDealer(i as Who)}>
                  <span className="seg-main">{p.name}</span>
                  <span className="seg-sub">{dealer === i ? 'Dealer' : t('starts')}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <RulesPanel setup={setup} onChange={setSetup} />
        <div className="sticky-action">
          <BigButton
            size="xl"
            disabled={two.length < 2}
            onClick={() => {
              const m = startMatch(setup.rules, setup.tour, dealer);
              setG(m.g);
              setTour(m.tour);
            }}
          >
            {two.length < 2 ? t('Pick two players') : t('Deal the cards')}
          </BigButton>
        </div>
      </div>
    );
  }

  return (
    <TrashTable
      g={g}
      setG={setG}
      two={two}
      known={known}
      onAgain={() => setG(null)}
      exit={exit}
      tour={tour ?? undefined}
      onNextMatch={() => {
        const m = nextMatch(g, tour);
        setG(m.g);
        setTour(m.tour);
      }}
    />
  );
}

const may = (id: Parameters<typeof unlocked>[0]) => unlocked(id, getEntitlements());

/** A new match: Premium checked now (without it, or with an older app in the room, the classic game). */
export function startMatch(rules: TrashRules, games: number, dealer: Who, members: Pick<Member, 'caps' | 'name'>[] = []) {
  const r = outdated(members, ROOM_CAPS.trash).length ? CLASSIC_TRASH : allowedTrash(rules, may);
  const n = may('trash.tournament') ? games : 0;
  return { g: newGame(dealer, undefined, isClassic(r) ? undefined : r), tour: n ? newTour(n, 2) : null };
}

/** The next match of a tournament (the winner deals), Premium checked again; none once it's over. */
export function nextMatch(g: Game, tour: Tour | null, members: Pick<Member, 'caps' | 'name'>[] = []): { g: Game | null; tour: Tour | null } {
  if (!tour || g.winner == null || !may('trash.tournament')) return { g: null, tour: null };
  const next = addGame(tour, [g.winner === 0 ? 1 : 0, g.winner === 1 ? 1 : 0]);
  if (tourOver(next)) return { g: null, tour: null };
  return { g: startMatch(g.rules ?? CLASSIC_TRASH, 0, g.winner, members).g, tour: next };
}

/**
 * The table. On one phone (`me` left out) both players share it and the middle turns to whoever's
 * turn it is. In a room every phone shows its own player at the bottom (`me`, null for phones that
 * only watch) and only lets that player move on their turn.
 */
export function TrashTable({
  g,
  setG,
  two,
  me,
  known,
  onAgain,
  exit,
  tour,
  onNextMatch,
}: {
  g: Game;
  setG: (g: Game) => void;
  two: Player[];
  me?: Who | null;
  known: boolean;
  /** Back to the start for a new game; left out on phones that can't start one. */
  onAgain?: () => void;
  exit?: () => void;
  /** Premium: the tournament before this match, and the next match (left out on phones that can't deal it). */
  tour?: Tour;
  onNextMatch?: () => void;
}) {
  const after = tour && g.phase === 'game-over' && g.winner != null ? addGame(tour, [g.winner === 0 ? 1 : 0, g.winner === 1 ? 1 : 0]) : null;
  const local = me === undefined;
  const mine = local || me === g.turn;
  // Each on their own phone: it buzzes when it's yours.
  useYourTurn(!local && mine && g.winner == null);
  const bottom: Who = local ? 0 : (me ?? 0);
  const top: Who = bottom === 0 ? 1 : 0;
  // On one phone the middle turns to the player opposite; on their own phone nobody needs that.
  const rotated = local && g.turn === 1;

  // What the held card is good for: its own face-down slot, any face-down slot (a Jack), swapping out
  // a Jack that lies in its slot, or nothing (onto the discard pile). The player moves it there:
  // drag it (or tap the spot).
  const hand = g.hand;
  const kind = kindOf(g);
  // Where the held card comes from, so it can glide from there into the hand spot.
  const [fly, setFly] = useState<{ x: number; y: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const id = window.setTimeout(() => setMsg(null), 1800);
    return () => window.clearTimeout(id);
  }, [msg]);

  // Confetti, except on the phone of the one who lost.
  const phase = g.phase;
  const lost = !local && me != null && g.winner != null && g.winner !== me;
  useEffect(() => {
    if (phase !== 'round-over' && phase !== 'game-over') return;
    if (lost) sfx.boo();
    else celebrate();
  }, [phase, lost]);

  const player = two[g.turn];
  // A move on this phone: the card glides from where it was touched. A move from the other phone:
  // work out where the card in play came from (the stock, the discard pile or a slot).
  const own = useRef(false);
  const play = (next: Game) => {
    own.current = true;
    setG(next);
  };
  const [seen, setSeen] = useState(g);
  if (seen !== g) {
    setSeen(g);
    if (!own.current) setFly(remoteFly(seen, g));
    own.current = false;
  }
  const from = (el: Element | null) => {
    const r = el?.getBoundingClientRect();
    setFly(r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null);
  };
  const tapStock = (el: Element) => {
    if (g.phase !== 'draw' || !mine) return;
    sfx.tick();
    buzz(10);
    from(el);
    play(draw(g));
  };
  const tapDiscard = (el: Element) => {
    if (!mine) return;
    if (g.phase === 'place') {
      dropOnDiscard();
      return;
    }
    if (g.phase !== 'draw' || !g.discard.length) return;
    const next = takeDiscard(g);
    if (next === g) {
      buzz([30, 30, 30]);
      shake(el);
      setMsg(t('You can only take it if you can use it'));
      return;
    }
    sfx.tick();
    from(el);
    play(next);
  };
  const miss = (text: string) => {
    buzz([30, 30, 30]);
    setMsg(text);
    return false;
  };
  /**
   * The held card dropped (or tapped) onto a slot. Returns whether it went in. `base` is the game to
   * play on: a card dragged straight from the discard pile is taken first.
   */
  const dropOnSlot = (who: Who, i: number, el: Element | null, base: Game = g) => {
    const card = base.hand;
    const k = kindOf(base);
    if (base.phase !== 'place' || !card || !mine) return false;
    if (who !== base.turn) return miss(t('That’s not your side'));
    if (k === 'toss') return miss(t('Fits nowhere: drag it onto the discard pile'));
    const slot = base.sides[who][i];
    if (!slot) return false;
    if (k !== 'wild' && i !== slotFor(card, base.rules)) return miss(t('Not there: this card goes into slot {slot}', { slot: SLOT_LABELS[slotFor(card, base.rules) as number] }));
    if (slot.up && k !== 'swap') return miss(t('That one is already face up'));
    const next = k === 'wild' ? place(base, i) : place(base);
    if (next === base) return false;
    sfx.pop();
    buzz(12);
    // The card that lay there comes up into the hand spot: turning over, or the swapped-out Jack.
    from(el);
    setMsg(null);
    play(next);
    return true;
  };
  /** The top of the discard pile dragged straight onto a slot: taken and played in one go. */
  const dragDiscard = (target: Element | null) => {
    const drop = target?.closest<HTMLElement>('[data-drop]');
    if (g.phase !== 'draw' || !mine || !drop || drop.dataset.drop === 'discard') return false;
    const taken = takeDiscard(g);
    if (taken === g) return miss(t('You can only take it if you can use it'));
    const [, who, i] = (drop.dataset.drop ?? '').split(':');
    return dropOnSlot(Number(who) as Who, Number(i), drop, taken);
  };
  const dropOnDiscard = () => {
    if (g.phase !== 'place' || !hand || !mine) return false;
    if (kind !== 'toss' && kind !== 'swap') return miss(t('You can still use this card'));
    sfx.boo();
    buzz([40, 30, 40]);
    setFly(null);
    setMsg(null);
    play(toss(g));
    return true;
  };

  const status = !mine
    ? t('{name}’s turn', { name: player.name })
    : g.phase === 'draw'
      ? t('{name}: draw a card', { name: player.name })
      : kind === 'toss'
        ? t('Fits nowhere: onto the discard pile')
        : kind === 'swap'
          ? t('Swap it for your Jack, or drag it onto the discard pile')
          : kind === 'wild'
            ? t('Jack. Drag it onto any face-down slot')
            : t('Drag the card onto its slot');

  const over = g.phase === 'round-over' || g.phase === 'game-over';

  return (
    <div className="tr fill">
      <Board g={g} who={top} player={two[top]} flipped={local} hint={mine} onSlot={(i, el) => dropOnSlot(top, i, el)} />

      <div className={`tr-middle${rotated ? ' flipped' : ''}`}>
        <button
          type="button"
          className={`tr-stock${g.phase === 'draw' && mine ? ' ready' : ''}`}
          onClick={(e) => tapStock(e.currentTarget)}
          aria-label={t('Draw a card')}
        >
          <span className="tr-count">{g.stock.length}</span>
        </button>
        <button
          type="button"
          data-drop="discard"
          className={`tr-discard${mine && (kind === 'toss' || kind === 'swap') ? ' drop-here' : ''}`}
          onClick={(e) => g.phase !== 'draw' && tapDiscard(e.currentTarget)}
          aria-label={g.phase === 'place' ? t('Discard pile') : t('Take the discard')}
        >
          {g.discard.length ? (
            g.phase === 'draw' && mine ? (
              <DragCard
                key={`${g.discard.length}${g.turn}`}
                className="tr-discard-card"
                card={g.discard[g.discard.length - 1]}
                rotated={rotated}
                onTap={(el) => tapDiscard(el)}
                onDrop={dragDiscard}
              />
            ) : (
              <CardFace card={g.discard[g.discard.length - 1]} />
            )
          ) : (
            <span className="tr-empty" />
          )}
        </button>
        <span className="tr-hand">
          {hand ? (
            <HeldCard
              key={`${g.turn}${hand.value}${hand.suit}${g.discard.length}${g.stock.length}`}
              card={hand}
              useless={kind === 'toss'}
              rotated={rotated}
              fly={fly}
              locked={!mine}
              onAutoToss={kind === 'toss' && mine ? dropOnDiscard : undefined}
              onDrop={(target) => {
                const drop = target?.closest<HTMLElement>('[data-drop]');
                if (!drop) return false;
                if (drop.dataset.drop === 'discard') return dropOnDiscard();
                const [, who, i] = (drop.dataset.drop ?? '').split(':');
                return dropOnSlot(Number(who) as Who, Number(i), drop);
              }}
            />
          ) : (
            <span className="tr-empty" />
          )}
        </span>
        <span className="tr-status">
          <span className="tr-status-name" style={{ color: player.color }}>
            <Avatar name={player.name} color={player.color} photo={player.photo} />
          </span>
          <span className="tr-status-text">{status}</span>
          {msg ? (
            <span key={msg} className="tr-status-hint tr-warn">
              {msg}
            </span>
          ) : (
            !known &&
            mine &&
            g.phase === 'draw' &&
            g.round === 1 &&
            g.discard.length === 0 && <span className="tr-status-hint">{t('Tap the stock. Or the discard pile, if you can use its card.')}</span>
          )}
        </span>
      </div>

      {g.rules && (
        <p className="pl-rules center">
          {[
            g.rules.mode === 'speed' ? t('Speed') : g.rules.mode === 'chaos' ? t('Chaos') : null,
            g.rules.jack === 'keep' ? t('Jacks: wild, stays put') : g.rules.jack === 'dead' ? t('Jacks: dead cards') : null,
            g.rules.kings === 'wild' ? t('Kings wild') : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      <Board g={g} who={bottom} player={two[bottom]} hint={mine} onSlot={(i, el) => dropOnSlot(bottom, i, el)} />

      {over && g.winner != null && (
        <div className="tr-over">
            {g.phase === 'game-over' && <Finished game="trash" players={two} end />}
          <div className="tr-over-card">
            <span className="kicker">{g.phase === 'game-over' ? t('Game over') : t('Round {n}', { n: g.round })}</span>
            <h2 className="bd-title big">
              {g.phase === 'game-over' ? t('{name} wins the game', { name: two[g.winner].name }) : t('{name} wins the round', { name: two[g.winner].name })}
            </h2>
            {g.phase === 'round-over' && (
              <p className="lead">
                {t('Next round: {a} plays {x} cards, {b} plays {y}.', {
                  a: two[g.winner].name,
                  x: Math.max(1, g.sizes[g.winner] - (g.rules?.mode === 'speed' ? 2 : 1)),
                  b: two[g.winner === 0 ? 1 : 0].name,
                  y: g.sizes[g.winner === 0 ? 1 : 0],
                })}
              </p>
            )}
            {g.phase === 'round-over' ? (
              local || me != null ? (
                <BigButton size="xl" onClick={() => play(nextRound(g))}>
                  {t('Next round')}
                </BigButton>
              ) : null
            ) : (
              <>
                {after && <Standings names={two.map((p) => p.name)} score={after.score} best="high" played={after.played} games={after.games} unit={(n) => (n === 1 ? t('1 win') : t('{n} wins', { n }))} />}
                {after && !tourOver(after) && onNextMatch ? (
                  <BigButton onClick={onNextMatch}>{t('Next match')}</BigButton>
                ) : (
                  onAgain && <BigButton onClick={onAgain}>{t('Play again')}</BigButton>
                )}
                {exit && (
                  <BigButton variant="glass" onClick={exit}>
                    {t('Back to games')}
                  </BigButton>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Where on screen the card now in play came from, worked out from the move (made on another phone). */
function remoteFly(prev: Game, g: Game) {
  if (!g.hand || g.phase !== 'place') return null;
  let el: Element | null = null;
  if (prev.phase === 'draw') el = document.querySelector(g.stock.length === prev.stock.length ? '.tr-discard' : '.tr-stock');
  else {
    const before = prev.sides[g.turn];
    const i = g.sides[g.turn].findIndex((s, j) => JSON.stringify(s) !== JSON.stringify(before[j]));
    if (i >= 0) el = document.querySelector(`[data-drop="slot:${g.turn}:${i}"]`);
  }
  const r = el?.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
}

/** One player's ten slots, A–5 on top and 6–10 below; the player opposite sees theirs upside down. */
function Board({
  g,
  who,
  player,
  flipped,
  hint,
  onSlot,
}: {
  g: Game;
  who: Who;
  player: Player;
  flipped?: boolean;
  /** Show where the held card goes (the phone whose turn it is, on every phone the same). */
  hint?: boolean;
  onSlot: (i: number, el: Element) => void;
}) {
  const slots = g.sides[who];
  const active = g.turn === who && !(g.phase === 'round-over' || g.phase === 'game-over');
  const hand = active && g.phase === 'place' ? g.hand : null;
  const wild = hand && slotFor(hand, g.rules) === 'wild' && usable(g, who, hand);
  const target = hint && hand && !wild && usable(g, who, hand) ? (slotFor(hand, g.rules) as number) : null;
  const up = slots.filter((s) => s.up).length;
  // Card size in plain pixels: container query units in a board turned upside down made iPhones drop
  // the far row of cards for a moment whenever a card changed (the same fix as the bus driver's).
  const [box, size] = useBox<HTMLDivElement>();
  // 8px of felt left free on every side, as before.
  const cw = fitCards({ w: size.w - 16, h: size.h - 16 }, 5, 2, 6, 6, 200);
  return (
    <section className={`tr-board${flipped ? ' flipped' : ''}${active ? ' active' : ''}`}>
      <div className="tr-board-head">
        <span className="bd-avatar xs" style={{ background: player.color }}>
          <Avatar name={player.name} color={player.color} photo={player.photo} />
        </span>
        <span className="tr-board-name">{player.name}</span>
        <span className="tr-board-count">
          {up}/{slots.length}
        </span>
        {g.dealer === who && <span className="tr-dealer">Dealer</span>}
      </div>
      <div className="tr-slots" ref={box} style={{ '--cw': `${cw}px` } as CSSProperties}>
        {SLOT_LABELS.map((label, i) => {
          const s = slots[i];
          if (!s) return <span key={i} className="tr-slot gone" />;
          return (
            <button
              key={i}
              type="button"
              data-drop={`slot:${who}:${i}`}
              className={`tr-slot${s.up ? ' up' : ''}${target === i ? ' target' : ''}${wild && hint && !s.up ? ' pickable' : ''}`}
              onClick={(e) => hand && onSlot(i, e.currentTarget)}
              aria-label={s.up ? `${label}: ${rankLabel(s.card.value)}` : t('Slot {label}', { label })}
            >
              {s.up ? <CardFace card={s.card} /> : <span className="pcard-face pcard-back" />}
              {!s.up && <span className="tr-slot-label">{label}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/**
 * The card in play. It glides in, face up, from wherever
 * it came from. Drag it onto a slot or the discard pile; if it's dropped anywhere else it slides back.
 */
function HeldCard({
  card,
  useless,
  rotated,
  fly,
  locked,
  onDrop,
  onAutoToss,
}: {
  card: Card;
  useless: boolean;
  /** The other player's card (on your own phone): only to look at. */
  locked: boolean;
  /** The middle is turned around for the player opposite: screen moves are mirrored inside it. */
  rotated: boolean;
  fly: { x: number; y: number } | null;
  onDrop: (target: Element | null) => boolean;
  /** Set for a card that's no use at all: after a moment it slides onto the discard pile by itself. */
  onAutoToss?: () => void;
}) {
  const autoTimer = useRef<number | undefined>(undefined);
  const { ref, drag, placed, handlers } = useCardDrag({ rotated, onDrop, onStart: () => window.clearTimeout(autoTimer.current) });
  const sign = rotated ? -1 : 1;

  // Glide in from where the card came from, already showing its face. Not in the middle turned
  // around: a moving card inside it gets a layer of its own, and iPhones then leave things out of
  // the turned part for a moment (see the .flipped rules in global.css).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !fly || typeof el.animate !== 'function') return;
    const r = el.getBoundingClientRect();
    const dx = fly.x - (r.left + r.width / 2);
    const dy = fly.y - (r.top + r.height / 2);
    if (Math.abs(dx) + Math.abs(dy) < 4) return;
    const timing = { duration: flyMs(Math.hypot(dx, dy)), easing: 'cubic-bezier(0.25, 0.75, 0.25, 1)' };
    if (rotated) ghostFly(el, [`translate(${dx}px, ${dy}px) scale(0.92)`, 'none'], timing);
    else el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(0.92)` }, { transform: 'none' }], timing);
    // Only when the card first shows up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // No use at all: after a short look, off it goes onto the discard pile (unless you grab it first).
  const tossRef = useRef(onAutoToss);
  tossRef.current = onAutoToss;
  const auto = !!onAutoToss;
  useEffect(() => {
    if (!auto) return;
    autoTimer.current = window.setTimeout(() => {
      const el = ref.current;
      const pile = document.querySelector('[data-drop="discard"]');
      if (!el || !pile || typeof el.animate !== 'function') return tossRef.current?.();
      const a = el.getBoundingClientRect();
      const b = pile.getBoundingClientRect();
      const dx = b.left + b.width / 2 - (a.left + a.width / 2);
      const dy = b.top + b.height / 2 - (a.top + a.height / 2);
      const timing = { duration: 260, easing: 'ease-in', fill: 'forwards' as const };
      if (rotated) return ghostFly(el, ['none', `translate(${dx}px, ${dy}px) rotate(-8deg)`], timing, () => tossRef.current?.());
      const anim = el.animate([{ transform: 'none' }, { transform: `translate(${dx * sign}px, ${dy * sign}px) rotate(-8deg)` }], timing);
      anim.onfinish = () => tossRef.current?.();
    }, AUTO_TOSS_MS);
    return () => window.clearTimeout(autoTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);

  return (
    <span
      ref={ref}
      className={`tr-hand-card${useless ? ' useless' : ''}${drag ? ' dragging' : ''}${fly ? ' gliding' : ''}`}
      style={placed ? { visibility: 'hidden' } : dragStyle(drag)}
      {...(locked ? {} : handlers)}
    >
      <CardFace card={card} />
    </span>
  );
}

/**
 * A card moving inside the middle turned around for the player opposite: a copy makes the move
 * outside it (screen coordinates, turned the same way), the card itself hidden meanwhile. A moving
 * card inside the turned part gets a layer of its own, and iPhones then leave things out of it.
 */
function ghostFly(el: HTMLElement, [from, to]: [string, string], timing: KeyframeAnimationOptions, done?: () => void) {
  const r = el.getBoundingClientRect();
  const ghost = el.cloneNode(true) as HTMLElement;
  Object.assign(ghost.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', zIndex: '60', pointerEvents: 'none' });
  // Sized like the card (its size comes from the middle it leaves).
  ghost.style.setProperty('--cw', getComputedStyle(el).getPropertyValue('--cw'));
  (el.closest('.tr') ?? document.body).appendChild(ghost);
  el.style.visibility = 'hidden';
  // Turned like the middle it stands for ('none' can't be combined with a turn: just the turn then).
  const turned = (tf: string) => (tf === 'none' ? 'rotate(180deg)' : `${tf} rotate(180deg)`);
  const a = ghost.animate([{ transform: turned(from) }, { transform: turned(to) }], timing);
  // The card's own place can still shift by a pixel or two while the copy is on its way (the line of
  // text beside it settling): the copy follows it, so it lands exactly where the card is and the card
  // taking over never jumps.
  let follow = requestAnimationFrame(function track() {
    if (!el.isConnected) return;
    const q = el.getBoundingClientRect();
    ghost.style.left = `${q.left}px`;
    ghost.style.top = `${q.top}px`;
    follow = requestAnimationFrame(track);
  });
  a.onfinish = a.oncancel = () => {
    cancelAnimationFrame(follow);
    if (done) {
      // The card leaves with the move: it stays hidden, and the copy stays where it landed until the
      // move is drawn (showing the card back at its old place for a frame made it twitch).
      done();
      requestAnimationFrame(() => requestAnimationFrame(() => ghost.remove()));
      return;
    }
    // The card first, the copy a moment later (both in the same place): never a frame with neither.
    el.style.visibility = '';
    requestAnimationFrame(() => requestAnimationFrame(() => ghost.remove()));
  };
}

const dragStyle = (drag: { dx: number; dy: number } | null) =>
  drag ? { transform: `translate(${drag.dx}px, ${drag.dy}px) scale(1.08) rotate(${drag.dx * 0.03}deg)` } : undefined;

/** A card that can be dragged straight to a slot, or tapped (the top of the discard pile). */
function DragCard({
  card,
  className,
  rotated,
  onDrop,
  onTap,
}: {
  card: Card;
  className: string;
  rotated: boolean;
  onDrop: (target: Element | null) => boolean;
  onTap: (el: HTMLElement) => void;
}) {
  const { ref, drag, placed, handlers } = useCardDrag({ rotated, onDrop, onTap });
  return (
    <span ref={ref} className={`${className}${drag ? ' dragging' : ''}`} style={placed ? { visibility: 'hidden' } : dragStyle(drag)} {...handlers}>
      <CardFace card={card} />
    </span>
  );
}
