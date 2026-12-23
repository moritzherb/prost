import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useHeld } from '../../lib/hold';
import BigButton from '../../components/BigButton';
import Glyph from '../../components/Glyph';
import Sheet from '../../components/Sheet';
import type { Card } from '../../lib/cards';
import { t } from '../../i18n';
import { rankLabel } from '../../lib/cards';
import Alert from '../../components/Alert';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { useTapGuard } from '../../lib/tapGuard';
import { useBarButton, useResetButton } from '../../lib/turn';
import type { GameProps } from '../types';
import { flyIn } from '../../lib/cardFly';
import Bump from '../../components/Bump';
import SoloCard, { lie, PileUnder } from '../solo/SoloCard';
import SoloEnd from '../solo/SoloEnd';
import { alive, guess, newGame, over, resting, won, type Game, type Guess } from './logic';
import { newDeck } from '../../lib/cards';
import { allowedBtd, CLASSIC_BTD, cleanBtd, isClassic, PLACE_COUNTS, TIME_LIMIT_S, type BtdRules } from './premium';
import SoloSheet, { dealOrder, deckOf, type SoloStart } from '../../premium/SoloSheet';
import { Locked } from '../../premium/PremiumLock';
import { ModeSeg, useMay, useStored } from '../../premium/RulesBits';
import { unlocked } from '../../premium/catalog';
import { getEntitlements } from '../../premium/store';
import { recordPlay } from '../../premium/solo';
import { useApp } from '../../state/AppState';

const may = (id: Parameters<typeof unlocked>[0]) => unlocked(id, getEntitlements());

/** A new game: Premium checked now. Daily and weekly cards are played with the classic rules (the same for everyone). */
function start(how: SoloStart<BtdRules>, rules: BtdRules): Game {
  const live =
    how.kind === 'free' ? allowedBtd(rules, may) : how.kind === 'challenge' ? (may('beat-the-deck.challenges') ? allowedBtd(how.rules, may) : CLASSIC_BTD) : CLASSIC_BTD;
  const shared = (how.kind === 'daily' || how.kind === 'weekly') && !may('beat-the-deck.daily');
  const kind = shared || (how.kind === 'challenge' && !may('beat-the-deck.challenges')) ? ({ kind: 'free' } as const) : how;
  const deck = dealOrder(deckOf('beat-the-deck', kind, newDeck()));
  return newGame(deck, isClassic(live) ? undefined : live);
}

/** When a wrong place is edge on, half way through turning over (.btd-place.turning: delay + duration). */
const TURN_MS = 1200;
/** The same when it is the last place (.turning.last): the red moment is shorter, the end is near. */
const TURN_LAST_MS = 760;

/** Beat the Deck: higher or lower on one of nine cards, through the whole deck. */
export default function BeatTheDeck({ exit }: GameProps) {
  const known = useApp().knows('beat-the-deck');
  const [setup, setSetup] = useStored<BtdRules>('beat-the-deck:setup', cleanBtd);
  const [g, setG] = useState(() => start({ kind: 'free' }, setup));
  const [how, setHow] = useState<SoloStart<BtdRules>>({ kind: 'free' });
  const [sheet, setSheet] = useState(false);
  // The sheet's changes: kept only when a game starts from it (Cancel drops them).
  const [draft, setDraft] = useState(setup);
  const mayNow = useMay();
  // The played cards, in order (the history button, off unless switched on in Modes & challenges).
  const [showHistory, setShowHistory] = useStored<boolean>('beat-the-deck:history', (raw) => raw === true);
  const [historyDraft, setHistoryDraft] = useState(showHistory);
  const [played, setPlayed] = useState<{ card: Card; right: boolean }[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  // Counts the games, so the Time attack clock starts once per game (not per guess).
  const [gameNo, setGameNo] = useState(0);
  const again = (next = how, rules = setup) => {
    // Without Premium, a daily or challenge start is a free game: said so on the screen too.
    const ok = next.kind === 'free' || may(next.kind === 'challenge' ? 'beat-the-deck.challenges' : 'beat-the-deck.daily');
    setHow(ok ? next : { kind: 'free' });
    setG(start(next, rules));
    setGameNo((n) => n + 1);
    setPick(null);
    setPlayed([]);
  };
  // Time attack: the whole deck within the limit, or the deck wins.
  const [left, setLeft] = useState<number | null>(null);
  // Shot-o-Clock over the game: the clock stops, and goes on from where it was (lib/hold.ts).
  const held = useHeld();
  useEffect(() => {
    setLeft(g.rules?.mode === 'time' ? TIME_LIMIT_S : null);
    // A new game starts the clock again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameNo, g.rules?.mode]);
  useEffect(() => {
    if (g.rules?.mode !== 'time' || held) return;
    const id = window.setInterval(() => setLeft((n) => (n == null ? n : n - 1)), 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameNo, g.rules?.mode, held]);
  useEffect(() => {
    if (left === 0 && !over(g)) setG({ ...g, failed: true });
    // Only when the clock moves: a new game is dealt while it still says 0.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);
  const [pick, setPick] = useState<number | null>(null);
  // A double tap on Higher or Lower would guess on the card just drawn, still flying.
  const guard = useTapGuard();
  const [asking, setAsking] = useState(false);
  // A wrong guess: the card lands, shows red a moment and the place lifts and turns over (.turning),
  // then lies face down (.down, the turn's second half). Worked out in the render, so the very
  // first frame already shows it face up; TURN_MS matches the CSS.
  const [turned, setTurned] = useState<Game | null>(null);
  // Only a place that really dies turns over (a Survival life keeps it up).
  const showing = g.last && !g.last.right && g.places[g.last.place].dead && turned !== g ? g.last.place : null;
  useEffect(() => {
    if (!g.last || g.last.right) return;
    const id = window.setTimeout(() => setTurned(g), over(g) ? TURN_LAST_MS : TURN_MS);
    return () => window.clearTimeout(id);
  }, [g]);
  // The end comes a beat after the last card has landed (its flight takes 420 ms), or the last
  // place has turned over (its turn ends 320 ms after TURN_MS).
  const [endOf, setEndOf] = useState<Game | null>(null);
  useEffect(() => {
    if (!over(g) || showing != null) return;
    const id = window.setTimeout(() => setEndOf(g), g.last?.right ? 720 : 450);
    return () => window.clearTimeout(id);
  }, [g, showing]);
  // The card drawn flies from the pile onto the place it was guessed for.
  const felt = useRef<HTMLDivElement>(null);
  const pile = useRef<HTMLSpanElement>(null);
  const flight = useRef<{ place: number; from: DOMRect } | null>(null);
  useLayoutEffect(() => {
    const f = flight.current;
    flight.current = null;
    const el = f && felt.current?.children[f.place]?.querySelector<HTMLElement>('.btd-top');
    if (el) flyIn(el, f.from, 420);
  }, [g]);
  const done = endOf === g;
  // Kept for the records once per game.
  const recorded = useRef<Game | null>(null);
  useEffect(() => {
    if (!done || recorded.current === g) return;
    recorded.current = g;
    recordPlay('beat-the-deck', { won: won(g), score: g.deck.length });
  }, [done, g]);
  // Start over, in the bar (asked first; not once the end shows, which has its own).
  useBarButton('options', g.deck.length === 52 - g.places.length && !g.last ? { label: t('Modes & challenges'), icon: 'options', run: () => (setDraft(setup), setHistoryDraft(showHistory), setSheet(true)) } : null);
  useResetButton(done ? null : () => g.last && setAsking(true));
  useEffect(() => {
    // A moment after the end screen is up, once its own entrance has run: both together stuttered.
    if (!done || !won(g)) return;
    const id = window.setTimeout(celebrate, 450);
    return () => window.clearTimeout(id);
  }, [done, g]);

  if (done)
    return (
      <SoloEnd
        game="beat-the-deck"
        won={won(g)}
        title={won(g) ? t('You beat the deck') : t('The deck wins')}
        lead={won(g) ? t('{n} of {of} places still open.', { n: alive(g), of: g.places.length }) : t('{n} cards were left in the pile.', { n: g.deck.length })}
        onAgain={() => again()}
        exit={exit}
      />
    );

  const play = (how: Guess) => {
    if (pick == null || !guard.ready()) return;
    const next = guess(g, pick, how);
    if (next === g) return;
    guard.mark();
    if (next.last?.right) {
      sfx.pop();
      buzz(10);
    } else {
      sfx.boo();
      buzz([30, 30, 30]);
    }
    const from = pile.current?.getBoundingClientRect();
    if (from) flight.current = { place: pick, from };
    setPlayed([...played, { card: next.places[pick].top, right: !!next.last?.right }]);
    setG(next);
    if (next.places[pick].dead || resting(next, pick)) setPick(null);
  };
  const sel = pick != null ? g.places[pick] : null;

  return (
    <div className="sol bd-play fill">
      {asking && (
        <Alert
          title={t('Start over?')}
          text={t('The cards are shuffled and dealt again.')}
          action={t('Start over')}
          onConfirm={() => {
            setAsking(false);
            again();
          }}
          onCancel={() => setAsking(false)}
        />
      )}
      <p className="sol-status">
        {sel ? t('Higher or lower than {rank}?', { rank: rankLabel(sel.top.value) }) : known ? '\u00a0' : t('Pick a card')}
      </p>
      {(g.rules || how.kind !== 'free') && (
        <p className="pl-rules center">
          {[
            how.kind === 'daily' ? t('Today’s cards') : how.kind === 'weekly' ? t('This week’s cards') : how.kind === 'challenge' ? t('Challenge') : null,
            g.lives != null ? t('Lives: {n}', { n: g.lives }) : null,
            left != null ? t('{n} s left', { n: Math.max(0, left) }) : null,
            g.rules?.mode === 'perfect' ? t('Perfect run') : null,
            g.rules?.level === 'hard' ? t('Hard: never the same place twice in a row') : g.rules?.level === 'easy' ? t('Easy: the same rank counts as right') : null,
          ]
            .filter(Boolean)
            .join(', ')}
        </p>
      )}
      <SoloSheet
        game="beat-the-deck"
        open={sheet}
        onClose={() => setSheet(false)}
        title={t('Modes & challenges')}
        features={{ daily: 'beat-the-deck.daily', challenges: 'beat-the-deck.challenges', stats: 'beat-the-deck.stats' }}
        rules={draft}
        cleanRules={cleanBtd}
        allCards={() => newDeck()}
        onPlay={(next) => (setSetup(draft), setShowHistory(historyDraft), again(next, draft))}
      >
        <section className="section">
          <h3 className="section-title">{t('Mode')}</h3>
          <ModeSeg
            value={mayNow('beat-the-deck.modes') ? draft.mode : 'classic'}
            feature="beat-the-deck.modes"
            modes={[
              { id: 'classic', name: t('Classic') },
              { id: 'survival', name: t('Survival') },
              { id: 'time', name: t('Time attack') },
              { id: 'perfect', name: t('Perfect run') },
            ]}
            onPick={(mode) => setDraft({ ...draft, mode })}
          />
        </section>
        <section className="section">
          <div className="settings-list">
            <button type="button" role="switch" aria-checked={historyDraft} className={`setting-row${historyDraft ? ' on' : ''}`} onClick={() => setHistoryDraft(!historyDraft)}>
              <span className="setting-text">
                <span className="setting-label">{t('Played cards button')}</span>
                <span className="setting-hint">{t('Every card played, in order')}</span>
              </span>
              <span className="switch">
                <span className="switch-knob" />
              </span>
            </button>
          </div>
        </section>
        <section className="section">
          <h3 className="section-title">{t('Difficulty')}</h3>
          {mayNow('beat-the-deck.difficulty') ? (
            <div className="panel nf-opts">
              <div className="nf-opt" role="radiogroup" aria-label={t('Places')}>
                <span className="nf-opt-label">{t('Places')}</span>
                {PLACE_COUNTS.map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={draft.places === n} className={`nf-pill${draft.places === n ? ' on' : ''}`} onClick={() => setDraft({ ...draft, places: n })}>
                    {n}
                  </button>
                ))}
              </div>
              <div className="nf-opt wrap" role="radiogroup" aria-label={t('Level')}>
                <span className="nf-opt-label">{t('Level')}</span>
                {(['easy', 'normal', 'hard'] as const).map((l) => (
                  <button key={l} type="button" role="radio" aria-checked={draft.level === l} className={`nf-pill${draft.level === l ? ' on' : ''}`} onClick={() => setDraft({ ...draft, level: l })}>
                    {l === 'easy' ? t('Easy') : l === 'hard' ? t('Hard') : t('Normal')}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <Locked feature="beat-the-deck.difficulty" locked className="preset-locked">
              <span className="preset-locked-title">{t('5, 9 or 12 places, easy or hard')}</span>
            </Locked>
          )}
        </section>
      </SoloSheet>
      <div ref={felt} className={`sol-felt btd-grid${g.places.length > 9 ? ' many' : ''}`}>
        {g.places.map((p, i) => {
          const face = !p.dead || showing === i;
          // The last guess: a green rim if it was right, red if not (gone once the place lies face down).
          const mark = g.last?.place === i && face ? (g.last.right ? ' right' : ' wrong') : '';
          return (
            <button
              key={i}
              type="button"
              className={`btd-place${pick === i ? ' picked' : ''}${showing === i ? (over(g) ? ' turning last' : ' turning') : p.dead ? ' down' : ''}`}
              aria-pressed={pick === i}
              disabled={p.dead || resting(g, i)}
              onClick={() => setPick(pick === i ? null : i)}
            >
              <PileUnder cards={p.below} up={face} />
              <SoloCard key={`${p.count}`} card={p.top} up={face} className={`btd-top${mark}`} style={lie(p.top)} />
            </button>
          );
        })}
      </div>
      <div className="sol-foot">
        <span ref={pile} className="sol-pile">
          <SoloCard up={false} />
          <Bump className="sol-pile-n" value={g.deck.length} by={1.15} />
        </span>
        {showHistory && (
          <button type="button" className="round-btn sol-history-btn" aria-label={t('Played cards')} onClick={() => setHistoryOpen(true)}>
            <Glyph name="count" />
          </button>
        )}
        <div className="btd-guess">
          <BigButton variant="light" disabled={pick == null} onClick={() => play('lower')}>
            {t('Lower')}
          </BigButton>
          <BigButton disabled={pick == null} onClick={() => play('higher')}>
            {t('Higher')}
          </BigButton>
        </div>
      </div>
      <Sheet open={historyOpen} onClose={() => setHistoryOpen(false)} title={t('Played cards')} closeLabel={t('Done')}>
        {played.length ? (
          <ol className="btd-history" aria-label={t('{n} cards played', { n: played.length })}>
            {played.map((x, i) => (
              <li key={i} className={x.right ? 'right' : 'wrong'}>
                <span className="btd-history-n">{i + 1}</span>
                <SoloCard card={x.card} />
                <span className="sr-only">{x.right ? t('Right') : t('Wrong')}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="preset-empty">{t('No cards played yet.')}</p>
        )}
      </Sheet>
    </div>
  );
}
