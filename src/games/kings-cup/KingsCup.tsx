import { flushSync } from 'react-dom';
import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import NextName from '../../components/NextName';
import DeckCount from '../../components/DeckCount';
import Sheet from '../../components/Sheet';
import { CardFace } from '../../components/PlayingCard';
import { rankLabel, type Card, type Suit } from '../../lib/cards';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { unfill } from '../../lib/noAutofill';
import { t, tx } from '../../i18n';
import { shuffle } from '../../lib/random';
import { load, save } from '../../lib/storage';
import { unlocked, type FeatureId } from '../../premium/catalog';
import { revealLook } from '../../premium/cosmetics';
import { useEntitlements } from '../../premium/store';
import { useCrewButton, usePlaying, useTurnBubble } from '../../lib/turn';
import { useApp, type Player } from '../../state/AppState';
import type { GameProps } from '../types';
import { layRing, SLOT_WIDTH, type Slot } from './ring';
import { isKing, LAST_KING_RULE, LAST_OF_FEWER_KINGS, type CardRule } from './rules';
import HouseRules, { typed, type KcSetup } from './HouseRules';
import { allowedDeck, allowedRules, CLASSIC_COUNTS, cleanDeck, cleanRules, deckFrom, kingsIn, ruleFor, type CustomRules } from './premium';
import Finished from '../../components/Finished';
import Avatar from '../../components/Avatar';
import Glyph from '../../components/Glyph';
import { CATEGORY_IDEAS, nextIdea, RULE_IDEAS } from './ideas';

interface State {
  /** The deck (52 cards, or the group's own), face down in a messy circle: cards[i] lies at slots[i]. */
  cards: Card[];
  slots: Slot[];
  taken: boolean[];
  turn: number;
  /** Whose turn it is, by id: the crew can change mid-game (someone added or gone) without the turn jumping. */
  turnId: string | null;
  /** The card just drawn by the current player (null = not drawn yet). */
  current: Card | null;
  kings: number;
  questionMasterId: string | null;
  /** Only one pair of mates at a time: a new 8 replaces them. */
  mate: [string, string] | null;
  /** Only one house rule at a time: a new Jack replaces it. */
  rule: string | null;
  /** Who drew the last King (the 4th in a classic deck) and drank the cup. */
  cupBy: string | null;
  over: boolean;
  /** Fixed when the game starts: the group's own rules, and how many Kings the deck holds. */
  rules: CustomRules;
  kingsTotal: number;
}

/** Suit names for the big card's label (lowercase, as the English label always read). */
const SUIT_LABEL: Record<Suit, string> = { hearts: tx('hearts'), diamonds: tx('diamonds'), spades: tx('spades'), clubs: tx('clubs') };

/** Fills {placeholders} in an already translated text with elements, e.g. a bold name. */
function rich(text: string, parts: Record<string, ReactNode>) {
  return text.split(/\{(\w+)\}/).map((piece, i) => <Fragment key={i}>{i % 2 ? parts[piece] : piece}</Fragment>);
}

/** A new game with the rules and deck that may be played (checked against Premium by the caller). */
const fresh = ({ rules, deck }: { rules: CustomRules; deck: Record<number, number> }): State => {
  const cards = shuffle(deckFrom(deck));
  return {
  cards,
  slots: layRing(cards.length),
  taken: Array<boolean>(cards.length).fill(false),
  turn: 0,
  turnId: null,
  current: null,
  kings: 0,
  questionMasterId: null,
  mate: null,
  rule: null,
  cupBy: null,
  over: false,
  rules,
  kingsTotal: kingsIn(cards),
  };
};

/**
 * Who's on: the same person as before however the crew changed. If they left, the one now in
 * their seat (the next in line) takes over.
 */
export function seatOf(ids: readonly string[], turn: number, turnId: string | null): number {
  const at = turnId == null ? -1 : ids.indexOf(turnId);
  return at >= 0 ? at : turn % ids.length;
}

/**
 * What the pills above the circle show: while a drawn card is still on its way, what was in play
 * before it (a Jack, 8 or Queen only changes them once it has turned face up).
 */
export function shownEffects<T>(live: T, before: T, drawn: boolean, landed: boolean): T {
  return drawn && !landed ? before : live;
}

const SETUP_KEY = 'kings-cup-setup';
function loadSetup(): KcSetup {
  const raw = load<Partial<KcSetup> | null>(SETUP_KEY, null);
  return { rules: cleanRules(raw?.rules), deck: cleanDeck(raw?.deck) ?? CLASSIC_COUNTS, deckId: typeof raw?.deckId === 'string' ? raw.deckId : undefined };
}

export default function KingsCup({ players, exit }: GameProps) {
  // Groups who know the game only see each card's rule name, not the explanation.
  const known = useApp().knows('kings-cup');
  const owned = useEntitlements();
  const [setup, setSetup] = useState<KcSetup>(loadSetup);
  // Checked against Premium each time a game starts: before the first card, and on Play again.
  const config = () => {
    const may = (id: FeatureId) => unlocked(id, owned);
    return { rules: allowedRules(setup.rules, may), deck: allowedDeck(setup.deck, may) };
  };
  const [s, setS] = useState<State>(() => fresh(config()));
  const [rulesOpen, setRulesOpen] = useState(false);
  // The setup when the sheet opened: Cancel puts it back.
  const [before, setBefore] = useState<KcSetup | null>(null);
  const started = s.taken.some(Boolean) || s.over;
  // A new deal only when what may be played changes (not on opening: the ring would jump).
  const configKey = JSON.stringify(config());
  const dealt = useRef(configKey);
  useEffect(() => {
    if (started || configKey === dealt.current) return;
    dealt.current = configKey;
    setS(fresh(config()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configKey]);
  const [ruleDraft, setRuleDraft] = useState('');
  // The sheet open over the table: everything in play, picking a mate (8) or writing a rule (Jack).
  const [sheet, setSheet] = useState<'effects' | 'mate' | null>(null);
  // Writing the Jack's rule: in the strip above the circle, where the keyboard never reaches, so nothing moves.
  const [writing, setWriting] = useState(false);
  const ruleField = useRef<HTMLInputElement>(null);
  const write = (draft: string) => {
    setRuleDraft(draft);
    // Focused in the tap itself, or a phone won't bring the keyboard up.
    flushSync(() => setWriting(true));
    ruleField.current?.focus({ preventScroll: true });
  };
  const stopWriting = () => {
    ruleField.current?.blur();
    setWriting(false);
    setRuleDraft('');
  };
  // An idea for the Categories card, shown under the circle (just a suggestion: nothing is set).
  const [category, setCategory] = useState<string | null>(null);
  // The last rule idea put in the field: another idea may replace it, never what was typed.
  const idea = useRef<string | null>(null);
  // Mate, rule or Question Queen just set: all three pills come alike, shrinking from the big ask down to the others' size.
  const [justSet, setJustSet] = useState<'mate' | 'rule' | null>(null);
  // The drawn card has turned face up: what it asks for (a mate, a rule) shows only from then on.
  const [landed, setLanded] = useState(false);
  const drawing = useRef(false);
  const timer = useRef<number>(undefined);
  // Where the tapped card lay, so the big card can fly out from there.
  const from = useRef<Slot | null>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // The circle (and the crown in its middle) stands in the middle of the screen, as far as the room
  // between the pills above and the button below allows. Measured, then moved by a translate.
  const stageRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const ring = ringRef.current;
    if (!stage || !ring) return;
    const centre = () => {
      ring.style.translate = '';
      const st = stage.getBoundingClientRect();
      const r = ring.getBoundingClientRect();
      const css = getComputedStyle(stage);
      const over = parseFloat(css.getPropertyValue('--kc-over')) || 0;
      const below = parseFloat(css.getPropertyValue('--kc-below')) || 0;
      const want = window.innerHeight / 2 - (r.top + r.height / 2);
      const shift = Math.min(Math.max(want, st.top + over - r.top), st.bottom - below - r.bottom);
      ring.style.translate = `0 ${Math.round(shift * 10) / 10}px`;
    };
    centre();
    const watch = new ResizeObserver(centre);
    watch.observe(stage);
    window.addEventListener('resize', centre);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', centre);
    };
  }, [s.over]);

  const seat = seatOf(players.map((p) => p.id), s.turn, s.turnId);
  const player = players[seat];
  // Add or remove someone mid-game: the card in play, the rules and the turn all stay.
  useCrewButton(s.over ? null : 'crew');
  useTurnBubble(s.over ? null : player);
  // The table is always being played (its button is there the whole time, so the bar can't tell).
  usePlaying(!s.over);
  const byId = (id: string) => players.find((p) => p.id === id);
  const lastKing = s.current && isKing(s.current) && s.kings === s.kingsTotal;
  const rule = s.current ? (lastKing ? (s.kingsTotal === 4 ? LAST_KING_RULE : LAST_OF_FEWER_KINGS) : ruleFor(s.current.value, s.rules)) : null;
  const myMate = s.mate?.[0] === player.id ? s.mate[1] : undefined;
  const left = s.taken.filter((t) => !t).length;

  // The slots below never re-render for anything but a card being taken (a landing card re-renders the screen).
  const drawRef = useRef<(i: number) => void>(() => {});
  const draw = (i: number) => {
    if (s.current || drawing.current || s.over || s.taken[i]) return;
    drawing.current = true;
    from.current = s.slots[i];
    const card = s.cards[i];
    const kings = s.kings + (isKing(card) ? 1 : 0);
    setS({
      ...s,
      taken: s.taken.map((t, j) => t || j === i),
      current: card,
      kings,
      turn: seat,
      turnId: player.id,
      questionMasterId: card.value === 12 ? player.id : s.questionMasterId,
      // A new 8 or Jack ends the old mates or rule (the drawer may set new ones, or not).
      mate: card.value === 8 ? null : s.mate,
      rule: card.value === 11 ? null : s.rule,
      cupBy: isKing(card) && kings === s.kingsTotal ? player.id : s.cupBy,
    });
    // The last King is cheered once its card has turned (below); any other card ticks mid-flight.
    if (isKing(card) && kings === s.kingsTotal) return;
    timer.current = window.setTimeout(() => {
      sfx.tick();
      buzz(isKing(card) ? [40, 40, 80] : 20);
    }, 650);
  };
  const cheered = useRef<Card | null>(null);
  useEffect(() => {
    if (!landed || !lastKing || cheered.current === s.current) return;
    cheered.current = s.current;
    celebrate();
  }, [landed, lastKing, s.current]);

  drawRef.current = draw;

  const next = () => {
    drawing.current = false;
    setRuleDraft('');
    setSheet(null);
    setWriting(false);
    setJustSet(null);
    setCategory(null);
    // The last King only empties the cup: the game goes on until every card is drawn.
    if (left === 0) return setS({ ...s, over: true });
    const n = (seat + 1) % players.length;
    setS({ ...s, current: null, turn: n, turnId: players[n].id });
  };

  const addRule = () => {
    const text = ruleDraft.trim();
    if (!text) return;
    sfx.pop();
    buzz();
    setS({ ...s, rule: text });
    setRuleDraft('');
    setWriting(false);
    setJustSet('rule');
  };

  const pickMate = (mate: Player) => {
    setS({ ...s, mate: [player.id, mate.id] });
    setSheet(null);
    setJustSet('mate');
  };

  // A Queen sets it by herself, the moment she has turned face up.
  const queened = landed && s.current?.value === 12;
  const live = { questionMasterId: s.questionMasterId, mate: s.mate, rule: s.rule };
  const wasShown = useRef(live);
  const shown = shownEffects(live, wasShown.current, !!s.current, landed);
  wasShown.current = shown;
  const questionMaster = shown.questionMasterId ? byId(shown.questionMasterId) : undefined;
  const [mateA, mateB] = shown.mate ? [byId(shown.mate[0]), byId(shown.mate[1])] : [];
  const mates = mateA && mateB ? ([mateA, mateB] as const) : null;
  // The 8 and the Jack ask the drawer for a mate or a rule (both optional).
  const asking = !landed ? null : s.current?.value === 8 ? 'mate' : s.current?.value === 11 ? 'rule' : null;
  const effectLines = <EffectLines questionMaster={questionMaster} mates={mates} rule={shown.rule} />;
  const effects = (questionMaster || mates || shown.rule) && (
    <section className="panel kc-effects">
      <h3 className="section-title">{t('In play')}</h3>
      {effectLines}
    </section>
  );

  if (s.over) {
    // Nobody once they have left the crew.
    const cup = s.cupBy ? byId(s.cupBy) : undefined;
    return (
      <div className="kc kc-end">
        <div className="bd-head">
          <span className="kicker">{t('Game over')}</span>
        <Finished game="kings-cup" end />
          <h2 className="bd-title big">{t('Deck’s empty')}</h2>
          <p className="lead">
            {cup
              ? s.kingsTotal === 4
                ? t('{name} drank the King’s Cup', { name: cup.name })
                : t('{name} drew the last King', { name: cup.name })
              : t('{n} cards drawn.', { n: s.cards.length - left })}
          </p>
        </div>
        {effects}
        <EndActions
          again={() => {
            dealt.current = configKey;
            setS(fresh(config()));
          }}
          exit={exit}
        />
      </div>
    );
  }

  return (
    <div className="kc fill">
      <div className="kc-status">
        <div className="bd-player">
          <span className="bd-avatar" style={{ background: player.color }}>
            <Avatar name={player.name} color={player.color} photo={player.photo} />
          </span>
          <span className="bd-player-text">
            <span className="bd-player-name">{player.name}</span>
            <span className="bd-player-sub">{s.current ? t('drew a card') : t('your turn')}</span>
          </span>
        </div>
        <DeckCount left={left} />
      </div>

      <div className="kc-stage" ref={stageRef}>
        {/* Small pills in a strip that is always kept free above the circle: nothing ever moves. While
            the Jack's rule is written, the field takes the strip (the keyboard covers only what's below). */}
        <div className="kc-chips">
          {writing ? (
            <form
              className="kc-writer"
              onSubmit={(e) => {
                e.preventDefault();
                addRule();
                ruleField.current?.blur();
              }}
            >
              <input
                ref={ruleField}
                id="kc-rule"
                type="text"
                name="prost-rule"
                className="add-player-input"
                aria-label={t('Write down your rule (optional)')}
                value={ruleDraft}
                maxLength={80}
                placeholder={unfill(t('e.g. No first names'))}
                autoComplete="off"
                enterKeyHint="done"
                onChange={(e) => {
                  idea.current = null;
                  setRuleDraft(e.target.value);
                }}
              />
              <button
                type="button"
                className="kc-writer-btn"
                aria-label={t('Random idea')}
                disabled={!!ruleDraft.trim() && ruleDraft !== idea.current}
                // Keeps the keyboard up: the field doesn't lose the focus.
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  const next = t(nextIdea(RULE_IDEAS, idea.current ?? undefined));
                  idea.current = next;
                  setRuleDraft(next);
                }}
              >
                <Glyph name="dice" />
              </button>
              <button type="submit" className="kc-writer-btn ok" aria-label={t('Save rule')} disabled={!ruleDraft.trim()} onPointerDown={(e) => e.preventDefault()}>
                ✓
              </button>
              <button type="button" className="kc-writer-btn" aria-label={t('Close the keyboard')} onClick={stopWriting}>
                ✕
              </button>
            </form>
          ) : (
            <>
              {questionMaster && (
                <button type="button" className={`kc-chip${queened ? ' settle' : ''}`} aria-label={t('{name} is Question Master', { name: questionMaster.name })} onClick={() => setSheet('effects')}>
                  <span aria-hidden="true">
                    <Glyph name="question" />
                  </span>
                  <span className="kc-chip-text">{questionMaster.name}</span>
                </button>
              )}
              {mates && (
                <button
                  type="button"
                  className={`kc-chip${justSet === 'mate' ? ' settle' : ''}`}
                  aria-label={t('{a} is mates with {b}', { a: mates[0].name, b: mates[1].name })}
                  onClick={() => setSheet(asking === 'mate' ? 'mate' : 'effects')}
                >
                  <span aria-hidden="true">
                    <Glyph name="mate" />
                  </span>
                  <span className="kc-chip-text">
                    {mates[0].name} &amp; {mates[1].name}
                  </span>
                </button>
              )}
              {shown.rule && (
                <button
                  type="button"
                  className={`kc-chip rule${justSet === 'rule' ? ' settle' : ''}`}
                  aria-label={shown.rule}
                  onClick={() => (asking === 'rule' ? write(shown.rule ?? '') : setSheet('effects'))}
                >
                  <span aria-hidden="true">
                    <Glyph name="rule" />
                  </span>
                  <span className="kc-chip-text">{shown.rule}</span>
                </button>
              )}
            </>
          )}
        </div>
        {/* Under the circle, over Next: Rules & deck before the first card, and what a card asks for. */}
        <div className="kc-below">
          {!started && (
            <button type="button" className="kc-chip" onClick={() => (setBefore(setup), setRulesOpen(true))}>
              <span aria-hidden="true">
                <Glyph name="rule" />
              </span>
              <span className="kc-chip-text">{t('Rules & deck')}</span>
            </button>
          )}
          {asking === 'mate' && !mates && (
            <button type="button" className="kc-chip ask" onClick={() => setSheet('mate')}>
              <span aria-hidden="true">
                <Glyph name="mate" />
              </span>
              <span className="kc-chip-text">{t('Pick your mate')}</span>
            </button>
          )}
          {asking === 'rule' && !s.rule && !writing && (
            <button type="button" className="kc-chip ask" onClick={() => write('')}>
              <span aria-hidden="true">
                <Glyph name="rule" />
              </span>
              <span className="kc-chip-text">{t('Set a rule')}</span>
            </button>
          )}
          {landed && s.current?.value === 10 && !lastKing && (
            <button type="button" className="text-btn random-btn kc-idea" onClick={() => setCategory((c) => nextIdea<string>(CATEGORY_IDEAS, c ?? undefined))}>
              <span className="kc-chip-text">{category ? t(category) : t('Need a category?')}</span>
              <Glyph key={category} name="dice" className={category ? 'glyph rolled' : 'glyph'} />
            </button>
          )}
        </div>
        <div className={`kc-ring${s.current ? ' revealing' : ''}`} ref={ringRef}>
          <Slots slots={s.slots} taken={s.taken} disabled={!!s.current} onPick={(i) => drawRef.current(i)} />
          {/* A King lights its tip only once its card has turned face up (not at the tap). */}
          <KingCrown kings={s.kings - (s.current && isKing(s.current) && !landed ? 1 : 0)} total={s.kingsTotal} crowning={!!lastKing && landed} />
          {!s.current && !known && <span className="kc-ring-hint">{t('Pick any card')}</span>}
          {s.current && rule && <Reveal key={s.cards.length - left} card={s.current} rule={rule} finale={!!lastKing} from={from.current} onLanded={setLanded} />}
        </div>
      </div>

      <Sheet open={sheet === 'mate'} onClose={() => setSheet(null)} title={t('Who’s your mate?')} closeLabel={t('Cancel')}>
        <div className="kc-action">
          <div className="pick-grid">
            {players
              .filter((p) => p.id !== player.id)
              .map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`pick-chip${myMate === p.id ? ' selected' : ''}`}
                  aria-pressed={myMate === p.id}
                  style={{ '--chip': p.color } as CSSProperties}
                  onClick={() => {
                    sfx.pop();
                    buzz();
                    pickMate(p);
                  }}
                >
                  <span className="pick-chip-avatar"><Avatar name={p.name} color={p.color} photo={p.photo} /></span>
                  <span className="pick-chip-name">{p.name}</span>
                </button>
              ))}
          </div>
        </div>
      </Sheet>

      <HouseRules
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        onCancel={() => {
          if (before) {
            setSetup(before);
            save(SETUP_KEY, before);
          }
          setRulesOpen(false);
        }}
        setup={setup}
        onChange={(next) => {
          setSetup(next);
          save(SETUP_KEY, next);
        }}
      />

      <Sheet open={sheet === 'effects'} onClose={() => setSheet(null)} title={t('In play')}>
        <div className="kc-effects">{effectLines}</div>
      </Sheet>

      {/* Always there (hidden while picking) so the circle doesn't jump when a card is drawn. */}
      <div className={`sticky-action${s.current ? '' : ' kc-idle'}`}>
        <BigButton size="xl" variant={lastKing ? 'primary' : 'light'} onClick={next} disabled={!s.current}>
          {left === 0 ? t('Finish game') : <NextName text={t('Next: {name} →')} name={players[(seat + 1) % players.length].name} />}
        </BigButton>
      </div>
    </div>
  );
}

/** The face-down cards of the circle (memoised: they only change when one is taken or the picking is locked). */
const Slots = memo(function Slots({ slots, taken, disabled, onPick }: { slots: Slot[]; taken: boolean[]; disabled: boolean; onPick: (i: number) => void }) {
  return (
    <div className="kc-slots">
      {slots.map((slot, i) =>
        taken[i] ? null : (
          <button
            key={i}
            type="button"
            className="kc-slot"
            style={{ left: `${slot.x}%`, top: `${slot.y}%`, '--rot': `${slot.rot}deg` } as CSSProperties}
            disabled={disabled}
            aria-label={t('Face-down card')}
            onClick={() => {
              sfx.pop();
              buzz(12);
              onPick(i);
            }}
          />
        ),
      )}
    </div>
  );
});

/**
 * The drawn card: flies out of the circle into the middle, grows big and flips face up.
 * Tap it to turn it over and read the rule on the back; tap again for the card.
 */
function Reveal({ card, rule, finale, from, onLanded }: { card: Card; rule: CardRule & { custom?: boolean }; finale: boolean; from: Slot | null; onLanded: (landed: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  // Half turns: odd = card face, even = the rule. Starts face up; the first flip is animated below.
  const [turns, setTurns] = useState(1);
  // Until the card has landed, its back is the card back (not the rule) and it can't be tapped.
  const [landed, setLanded] = useState(false);
  const known = useApp().knows('kings-cup');
  useEffect(() => {
    onLanded(landed);
    return () => onLanded(false);
  }, [landed, onLanded]);
  useLayoutEffect(() => {
    const el = ref.current;
    const face = inner.current;
    const ring = el?.parentElement;
    if (!el || !face || !ring || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setLanded(true);
      return;
    }
    // Flight and flip both run as compositor animations, with no React render until the card lands.
    const look = revealLook();
    if (from && look.flight) {
      // Measured in the ring's own coordinates, so it lines up even if the page moves.
      const size = ring.offsetWidth;
      const dx = ((from.x - 50) / 100) * size;
      const dy = ((from.y - 50) / 100) * size;
      const scale = ((SLOT_WIDTH / 100) * size) / el.offsetWidth;
      el.animate(
        [{ transform: `translate(${dx}px, ${dy}px) rotate(${from.rot}deg) scale(${scale})` }, { transform: 'translate(0, 0) rotate(0deg) scale(1)' }],
        { duration: 700, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }
    const flip = face.animate(look.frames, { duration: look.duration, delay: 90, easing: look.easing, fill: 'backwards' });
    flip.onfinish = () => setLanded(true);
    return () => flip.cancel();
  }, [from]);

  const showsRule = turns % 2 === 0;
  const title = rule.custom ? typed(rule.title) : t(rule.title);
  const text = rule.custom ? typed(rule.text) : t(rule.text);
  return (
    <div ref={ref} className="kc-reveal">
      <button
        type="button"
        className="kc-big"
        aria-label={
          showsRule
            ? t('{title}: {text} Tap to see the card.', { title, text })
            : t('{rank} of {suit}. Tap for the rule.', { rank: rankLabel(card.value), suit: t(SUIT_LABEL[card.suit]) })
        }
        disabled={!landed}
        onClick={() => {
          sfx.tick();
          buzz(10);
          setTurns((t) => t + 1);
        }}
      >
        <span ref={inner} className="kc-big-inner" style={{ transform: `rotateY(${180 * (turns + 1)}deg)` }}>
          <CardFace card={card} />
          {/* Both backs stay in place the whole time: nothing is built when the card lands, so the
              flip never stalls at its end. The rule only shows once it has landed. */}
          <span className={`pcard-face kc-rule-face${finale ? ' finale' : ''}`} style={landed ? undefined : { visibility: 'hidden' }}>
            <span className="kc-rule-face-emoji">
              <Glyph name={rule.icon} />
            </span>
            <span className="kc-rule-face-title">{title}</span>
            <span className="kc-rule-face-text">{text}</span>
          </span>
          <span className="pcard-face pcard-back" style={landed ? { visibility: 'hidden' } : undefined} />
        </span>
      </button>
      {!known && landed && <span className="kc-big-hint">{showsRule ? t('Tap for the card') : t('Tap for the rule')}</span>}
    </div>
  );
}

const TIPS = [
  [13, 30],
  [37, 20],
  [63, 20],
  [87, 30],
];
/** Which tips a deck with 1–4 Kings lights (a gem on each one in play). */
const TIPS_FOR: Record<number, number[]> = { 1: [1], 2: [0, 3], 3: [0, 1, 3], 4: [0, 1, 2, 3] };

/**
 * A crown in the middle while someone picks: it idles gently, and each King drawn lights one of its
 * tips. The last King gets it: once that card has landed, the crown hops onto it, and with the
 * next card it goes back to the middle, all tips lit.
 */
function KingCrown({ kings, total, crowning }: { kings: number; total: number; crowning: boolean }) {
  const tips = (TIPS_FOR[total] ?? TIPS_FOR[4]).map((i) => TIPS[i]);
  return (
    <span className={`kc-crown-wrap${crowning ? ' crowning' : ''}`} role="img" aria-label={total === 4 ? t('{n} of 4 Kings drawn', { n: kings }) : t('{n} of {total} Kings drawn', { n: kings, total })}>
      <span className="kc-crown-glow" />
      <svg className="kc-crown" viewBox="0 0 100 100">
        <path className="kc-crown-body" d="M18 70 13 32 27 49 37 22 50 47 63 22 73 49 87 32 82 70z" />
        <rect className="kc-crown-band" x="17" y="66" width="66" height="13" rx="3" />
        <circle className="kc-crown-gem" cx="35" cy="72.5" r="3.2" />
        <circle className="kc-crown-gem" cx="50" cy="72.5" r="3.2" />
        <circle className="kc-crown-gem" cx="65" cy="72.5" r="3.2" />
        {tips.map(([x, y], i) => (
          <circle key={i} className={`kc-crown-tip${i < kings ? ' on' : ''}`} cx={x} cy={y} r="5.5" />
        ))}
      </svg>
    </span>
  );
}

/** What is in play right now, one line each, written out in full. */
function EffectLines({
  questionMaster,
  mates,
  rule,
}: {
  questionMaster?: Player;
  mates: readonly [Player, Player] | null;
  rule: string | null;
}) {
  return (
    <>
      {questionMaster && (
        <div className="kc-effect">
          <span className="kc-effect-icon">
            <Glyph name="question" />
          </span>
          <span>{rich(t('{name} is Question Master'), { name: <strong>{questionMaster.name}</strong> })}</span>
        </div>
      )}
      {mates && (
        <div className="kc-effect">
          <span className="kc-effect-icon">
            <Glyph name="mate" />
          </span>
          <span>{rich(t('{a} is mates with {b}'), { a: <strong>{mates[0].name}</strong>, b: <strong>{mates[1].name}</strong> })}</span>
        </div>
      )}
      {rule && (
        <div className="kc-effect">
          <span className="kc-effect-icon">
            <Glyph name="rule" />
          </span>
          <span>{rule}</span>
        </div>
      )}
    </>
  );
}
