import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import BigButton from '../../components/BigButton';
import { t, tx } from '../../i18n';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { load, save } from '../../lib/storage';
import type { GameProps } from '../types';
import { flyIn, reducedMotion } from '../../lib/cardFly';
import { EASE_OUT } from '../../lib/listMotion';
import Bump from '../../components/Bump';
import SoloCard, { lie, PileUnder } from '../solo/SoloCard';
import SoloEnd from '../solo/SoloEnd';
import { anyMove, deal, deckFor, move, newGame, over, targets, won, type Game } from './logic';
import { cardName, newDeck } from '../../lib/cards';
import Sheet from '../../components/Sheet';
import Stepper from '../../components/Stepper';
import { allowedAcc, CLASSIC_ACC, cleanAcc, DECKS, isClassic, START, type AccRules } from './premium';
import SoloSheet, { dealOrder, deckOf, type SoloStart } from '../../premium/SoloSheet';
import { Locked } from '../../premium/PremiumLock';
import { useMay, useStored } from '../../premium/RulesBits';
import { unlocked } from '../../premium/catalog';
import { getEntitlements } from '../../premium/store';
import { recordPlay } from '../../premium/solo';

const may = (id: Parameters<typeof unlocked>[0]) => unlocked(id, getEntitlements());

/** A new game: Premium checked now. Daily and weekly cards are played with the classic rules (the same for everyone). */
function start(how: SoloStart<AccRules>, rules: AccRules): Game {
  const shared = how.kind === 'daily' || how.kind === 'weekly';
  const ok = shared ? may('accordion.daily') : how.kind === 'challenge' ? may('accordion.challenges') : true;
  const live = !ok || shared ? CLASSIC_ACC : allowedAcc(how.kind === 'challenge' ? how.rules : rules, may);
  const deck = dealOrder(deckOf('accordion', ok ? how : { kind: 'free' }, shared ? newDeck() : deckFor(live)));
  return deal(newGame(deck, isClassic(live) ? undefined : live));
}

const REACH_NAME = { classic: tx('Classic (1 or 3 back)'), easy: tx('Easy (1, 2 or 3 back)'), hard: tx('Hard (only 3 back)'), far: tx('Far (1, 3 or 5 back)') } as const;

/** Accordion: deal, squeeze the line together; one pile left is the rare win. */
export default function Accordion({ exit }: GameProps) {
  const [setup, setSetup] = useStored<AccRules>('accordion:setup', cleanAcc);
  const [how, setHow] = useState<SoloStart<AccRules>>({ kind: 'free' });
  const [g, setG] = useState(() => start({ kind: 'free' }, setup));
  const [sheet, setSheet] = useState(false);
  const mayNow = useMay();
  // Undo and history (Premium, fixed when the game starts): the games before each move, and the moves.
  const [undoOn, setUndoOn] = useState(() => may('accordion.undo'));
  const [past, setPast] = useState<Game[]>([]);
  const [moves, setMoves] = useState<string[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const step = (next: Game, text: string) => {
    setTouched(true);
    if (undoOn) {
      setPast((p) => [...p, g]);
      setMoves((m) => [...m, text]);
    }
    setG(next);
  };
  const again = (next = how) => {
    // Without Premium, a daily or challenge start is a free game: said so on the screen too.
    const ok = next.kind === 'free' || may(next.kind === 'challenge' ? 'accordion.challenges' : 'accordion.daily');
    setHow(ok ? next : { kind: 'free' });
    setTouched(false);
    setG(start(next, setup));
    setUndoOn(may('accordion.undo'));
    setPast([]);
    setMoves([]);
    setPick(null);
  };
  // Kept for the records once per game.
  const recorded = useRef<Game | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [best, setBest] = useState(() => load<number | null>('accordion-best', null));
  // The line can't get shorter: the best kept, a win cheered.
  useEffect(() => {
    if (!over(g)) return;
    const n = g.piles.length;
    if (won(g)) celebrate();
    if (recorded.current !== g) {
      recorded.current = g;
      recordPlay('accordion', { won: won(g), score: n });
    }
    setBest((b) => {
      if (b != null && b <= n) return b;
      save('accordion-best', n);
      return n;
    });
  }, [g]);

  // A card dealt flies from the pile into the line, a pile moved flies onto the one it goes on.
  // The line scrolls with the newest card; squeezed together, it comes back up by itself.
  const felt = useRef<HTMLDivElement>(null);
  const pileEl = useRef<HTMLSpanElement>(null);
  const flight = useRef<{ pile: number; from: DOMRect } | null>(null);
  useLayoutEffect(() => {
    const f = flight.current;
    flight.current = null;
    const pileBox = f && (felt.current?.children[f.pile] as HTMLElement | undefined);
    if (!f || !pileBox) return;
    // The line scrolls to its place at once (the card's flight is worked out against it), and every
    // pile glides from where it was instead: a jump of a whole row reads as a glitch.
    const line = felt.current!;
    const was = line.scrollTop;
    pileBox.scrollIntoView({ block: 'nearest' });
    const moved = line.scrollTop - was;
    if (moved && !reducedMotion()) {
      for (const c of line.children) c.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], { duration: 320, easing: EASE_OUT });
    }
    const el = pileBox.querySelector<HTMLElement>('.acc-top');
    // The pile starts `moved` lower (the glide), so the card is told to start that much higher.
    if (el) flyIn(el, new DOMRect(f.from.x, f.from.y - moved, f.from.width, f.from.height), 420);
  }, [g]);

  if (over(g)) {
    const n = g.piles.length;
    return (
      <SoloEnd
        game="accordion"
        won={won(g)}
        title={won(g) ? t('One pile left: solved') : t('{n} piles left', { n })}
        lead={best != null ? t('Your best: {n} piles', { n: best }) : undefined}
        onAgain={() => again()}
        exit={exit}
      />
    );
  }

  const go = (from: number, to: number) => {
    sfx.pop();
    buzz(10);
    const rect = felt.current?.children[from]?.querySelector('.acc-top')?.getBoundingClientRect();
    if (rect) flight.current = { pile: to, from: rect };
    step(move(g, from, to), t('Pile {a} onto pile {b}', { a: from + 1, b: to + 1 }));
    setPick(null);
  };
  const tap = (i: number) => {
    if (pick != null && targets(g, pick).includes(i)) return go(pick, i);
    const to = targets(g, i);
    if (to.length === 1) return go(i, to[0]);
    if (to.length > 1) return setPick(pick === i ? null : i);
    buzz([20, 30, 20]);
    setPick(null);
  };
  const open = pick != null ? targets(g, pick) : [];

  return (
    <div className="sol bd-play fill">
      <p className="sol-status">{pick != null ? t('Onto which pile?') : anyMove(g) ? t('Tap a pile to move it') : t('Deal the next card')}</p>
      {(g.rules || how.kind !== 'free') && (
        <p className="pl-rules center">
          {[
            how.kind === 'daily' ? t('Today’s cards') : how.kind === 'weekly' ? t('This week’s cards') : how.kind === 'challenge' ? t('Challenge') : null,
            g.rules?.match === 'rank' ? t('Only the same rank') : g.rules?.match === 'suit' ? t('Only the same suit') : null,
            g.rules && g.rules.reach !== 'classic' ? t(REACH_NAME[g.rules.reach]) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      <div className="preset-actions acc-tools">
        {!touched && (
          <button type="button" className="text-btn" onClick={() => setSheet(true)}>
            {t('Modes & challenges')}
          </button>
        )}
        {undoOn && (
          <>
            <button
              type="button"
              className="text-btn"
              disabled={!past.length}
              onClick={() => {
                setG(past[past.length - 1]);
                setPast(past.slice(0, -1));
                setMoves(moves.slice(0, -1));
                setPick(null);
              }}
            >
              {t('Undo')}
            </button>
            <button type="button" className="text-btn" disabled={!moves.length} onClick={() => setHistoryOpen(true)}>
              {t('History')}
            </button>
          </>
        )}
      </div>
      <Sheet open={historyOpen} onClose={() => setHistoryOpen(false)} title={t('History')} closeLabel={t('Done')}>
        <ol className="acc-history">
          {moves.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ol>
      </Sheet>
      <SoloSheet
        game="accordion"
        open={sheet}
        onClose={() => setSheet(false)}
        title={t('Modes & challenges')}
        features={{ daily: 'accordion.daily', challenges: 'accordion.challenges' }}
        rules={setup}
        cleanRules={cleanAcc}
        allCards={(r) => deckFor(r)}
        onPlay={(next) => again(next)}
      >
        <section className="section">
          <h3 className="section-title">{t('Rules')}</h3>
          {mayNow('accordion.rules') ? (
            <div className="panel nf-opts no-rounds">
              <div className="nf-opt wrap" role="radiogroup" aria-label={t('Piles match by')}>
                <span className="nf-opt-label">{t('Piles match by')}</span>
                {(['both', 'rank', 'suit'] as const).map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={setup.match === m} className={`nf-pill${setup.match === m ? ' on' : ''}`} onClick={() => setSetup({ ...setup, match: m })}>
                    {m === 'both' ? t('Rank or suit') : m === 'rank' ? t('Rank') : t('Suit')}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <Locked feature="accordion.rules" locked className="preset-locked">
              <span className="preset-locked-title">{t('Only rank, only suit, longer moves')}</span>
            </Locked>
          )}
        </section>
        <section className="section">
          <h3 className="section-title">{t('Difficulty')}</h3>
          {mayNow('accordion.difficulty') ? (
            <div className="panel nf-opts no-rounds">
              <div className="nf-opt wrap" role="radiogroup" aria-label={t('Moves')}>
                <span className="nf-opt-label">{t('Moves')}</span>
                {(['classic', 'easy', 'hard', 'far'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={setup.reach === r}
                    disabled={r === 'far' && !mayNow('accordion.rules')}
                    className={`nf-pill sm${setup.reach === r ? ' on' : ''}`}
                    onClick={() => setSetup({ ...setup, reach: r })}
                  >
                    {t(REACH_NAME[r])}
                  </button>
                ))}
              </div>
              <div className="nf-opt" role="radiogroup" aria-label={t('Deck')}>
                <span className="nf-opt-label">{t('Deck')}</span>
                {DECKS.map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={setup.deck === n} className={`nf-pill${setup.deck === n ? ' on' : ''}`} onClick={() => setSetup({ ...setup, deck: n })}>
                    {n}
                  </button>
                ))}
              </div>
              <Stepper label={t('Cards dealt at the start')} value={setup.start} min={START.min} max={START.max} name={String} onChange={(n) => setSetup({ ...setup, start: n })} />
            </div>
          ) : (
            <Locked feature="accordion.difficulty" locked className="preset-locked">
              <span className="preset-locked-title">{t('Deck size, start, easy or hard moves')}</span>
            </Locked>
          )}
          <BigButton onClick={() => (setSheet(false), again({ kind: 'free' }))}>{t('Play with these settings')}</BigButton>
        </section>
      </SoloSheet>
      <div ref={felt} className="sol-felt acc-line">
        {g.piles.map((p, i) => (
          <button key={`${p[0].value}${p[0].suit}`} type="button" className={`acc-pile${pick === i ? ' picked' : ''}${open.includes(i) ? ' target' : ''}`} onClick={() => tap(i)}>
            <PileUnder cards={p.slice(0, -1)} />
            <SoloCard key={p.length} card={p[p.length - 1]} className="acc-top" style={lie(p[p.length - 1])} />
            {p.length > 1 && <span className="acc-n">{p.length}</span>}
          </button>
        ))}
      </div>
      <div className="sol-foot">
        <span ref={pileEl} className="sol-pile">
          <SoloCard up={false} className={g.deck.length ? '' : 'gone'} />
          <Bump className="sol-pile-n" value={g.deck.length} by={1.15} />
        </span>
        <BigButton
          size="xl"
          disabled={!g.deck.length}
          onClick={() => {
            sfx.tick();
            const from = pileEl.current?.getBoundingClientRect();
            if (from) flight.current = { pile: g.piles.length, from };
            const card = g.deck[g.deck.length - 1];
            step(deal(g), t('Dealt {card}', { card: cardName(card) }));
            setPick(null);
          }}
        >
          {t('Deal')}
        </BigButton>
      </div>
    </div>
  );
}
