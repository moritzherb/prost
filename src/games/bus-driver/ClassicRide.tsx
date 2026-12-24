import { useEffect, useRef, useState } from 'react';
import BigButton from '../../components/BigButton';
import DeckCount from '../../components/DeckCount';
import PlayingCard from '../../components/PlayingCard';
import { t } from '../../i18n';
import type { Card } from '../../lib/cards';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { useHeld } from '../../lib/hold';
import { draw } from '../../lib/random';
import { useTurnBubble } from '../../lib/turn';
import type { Player } from '../../state/AppState';
import Answers, { AUTO_NEXT_MS, ONWARD_MS, Verdict, VERDICT_DELAY_MS } from './Answers';
import CardRow from './CardRow';
import type { RideStats } from './RideFinish';
import type { RideProgress, RideRun } from './online-logic';
import { QUESTIONS, type Guess, type QuestionId, type Result } from './logic';
import type { OnWrong } from './premium';
import { answerRide, startRide, type RideState } from './ride';
import { dailyDeck } from './daily';
import Avatar from '../../components/Avatar';


interface Reveal {
  card: Card;
  result: Result;
  shown: Card[];
  reshuffled: boolean;
  /** Flip number of this card, keeps the flip animation on the same card. */
  index: number;
}

export default function ClassicRide({
  driver,
  onFinish,
  ids = QUESTIONS.map((q) => q.id),
  onWrong = 'start',
  daily,
  onProgress,
  resume,
}: {
  driver: Player;
  /** On several phones: how the ride goes, for everyone watching, and the ride itself (kept by the room). */
  onProgress?: (p: RideProgress, run: RideRun) => void;
  /** On several phones: the ride as the room kept it, after a reload. */
  resume?: { s: RideState; decks: number };
  onFinish: (stats: RideStats) => void;
  /** The questions in order (Premium: by the ride's length, or a custom ride's own). */
  ids?: QuestionId[];
  onWrong?: OnWrong;
  /** The daily challenge's day: today's deck (and today's fresh decks), the same for everyone. */
  daily?: string;
}) {
  useTurnBubble(driver);
  const [ride, setRide] = useState<RideState>(() => resume?.s ?? startRide(daily ? dailyDeck(daily) : undefined));
  const decks = useRef(resume?.decks ?? 0);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const answered = useRef(false);

  // The classic ride uses all five questions, "Which suit?" included; Premium rides their own.
  const questions = ids.map((id) => QUESTIONS.find((q) => q.id === id)!);

  /* ---------- Riding ---------- */
  const answer = (guess: Guess) => {
    if (reveal || answered.current) return;
    answered.current = true;
    // Any card still in the deck can come next. The shuffled order stays in the daily challenge (the same
    // for everyone) and in a room (the host checks each answer against the deck it knows: rideMove).
    const from = daily || onProgress || !ride.deck.length ? ride : { ...ride, deck: draw(ride.deck).flat() };
    const step = answerRide(from, guess, questions.length, daily ? () => dailyDeck(daily, ++decks.current) : undefined, onWrong);
    setReveal({ card: step.card, result: step.result, shown: step.shown, reshuffled: step.reshuffled, index: ride.drawn });
    setRide(step.state);
    window.setTimeout(() => {
      if (step.state.done) celebrate();
      else if (step.result.outcome === 'correct') {
        sfx.pop();
        buzz(20);
      } else {
        sfx.boo();
        buzz(step.result.outcome === 'same' ? [80, 60, 80, 60, 200] : [60, 40, 120]);
      }
    }, VERDICT_DELAY_MS);
  };

  const next = () => {
    answered.current = false;
    if (ride.done) onFinish({ attempt: ride.attempt, drunk: ride.drunk, drawn: ride.drawn });
    setReveal(null);
  };

  const shotHeld = useHeld();
  // Right: the next question (or the end) comes by itself, a tap on the button skips the wait; not
  // while Shot-o-Clock is over the game (lib/hold.ts).
  const onward = !!reveal && reveal.result.outcome === 'correct';
  useEffect(() => {
    if (!onward || shotHeld) return;
    const id = window.setTimeout(next, VERDICT_DELAY_MS + (ride.done ? AUTO_NEXT_MS : ONWARD_MS));
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onward, reveal, shotHeld]);

  // Which question is on screen: the one just answered, or the next one.
  const q = reveal ? reveal.shown.length - 1 : ride.streak.length;
  const question = questions[q];
  const held = reveal ? reveal.shown.slice(0, -1) : ride.streak;
  const failed = reveal && reveal.result.outcome !== 'correct';

  const report = useRef(onProgress);
  report.current = onProgress;
  useEffect(() => {
    report.current?.({
      at: q,
      total: questions.length,
      attempt: ride.attempt - (failed ? 1 : 0),
      drunk: ride.drunk,
      cards: reveal ? reveal.shown : ride.streak,
      outcome: reveal?.result.outcome ?? null,
    }, { kind: 'classic', s: ride, decks: decks.current });
    // Once per answer and per next question: ride and reveal change together.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ride, reveal]);

  let verdict = null;
  let nextLabel = '';
  if (reveal) {
    if (ride.done) {
      verdict = <Verdict tone="correct" icon="finish" title={t('All correct')} sub={t('The bus has arrived.')} />;
      nextLabel = t('Finish the ride');
    } else if (!failed) {
      verdict = (
        <Verdict tone="correct" icon="check" title={t('Correct')} sub={t('Next: {question}', { question: t(questions[q + 1].title) })} />
      );
      nextLabel = t('Next');
    } else {
      const { sips, outcome } = reveal.result;
      verdict = (
        <Verdict
          tone={outcome}
          icon={outcome === 'same' ? 'zap' : 'beer'}
          title={outcome === 'same' ? t('Same value. Drink {n}', { n: sips }) : t('Wrong. Drink {n}', { n: sips })}
          sub={onWrong === 'stay' ? t('Same question again') : t('Back to question 1.')}
        />
      );
      nextLabel = onWrong === 'stay' ? t('Try again') : t('Start over');
    }
  }

  return (
    <div className="bd bd-turn fill">
      <div className="bd-progress" aria-label={t('Question {n} of {total}', { n: q + 1, total: questions.length })}>
        {questions.map((_, i) => (
          <span key={i} className={i < q ? 'done' : i === q ? (reveal ? (failed ? 'fail' : 'done') : 'now') : ''} />
        ))}
      </div>

      <div className="bd-player">
        <span className="bd-avatar" style={{ background: driver.color }}>
          <Avatar name={driver.name} color={driver.color} photo={driver.photo} />
        </span>
        <span className="bd-player-text">
          <span className="bd-player-name">{driver.name}</span>
          <span className="bd-player-sub">
            {t('Attempt {n}: {sips} sips', { n: ride.attempt - (failed ? 1 : 0), sips: ride.drunk })}
          </span>
        </span>
        <DeckCount left={ride.deck.length} />
      </div>

      <CardRow count={held.length + 1}>
        {held.map((c, i) => (
          <PlayingCard key={i} card={c} />
        ))}
        <PlayingCard key={`slot-${reveal ? reveal.index : ride.drawn}`} card={reveal?.card} faceUp={!!reveal} waiting={!reveal} />
      </CardRow>

      <h2 className="bd-question">{t(question.title)}</h2>

      <div className="bd-foot">
        {reveal ? (
          <>
            {verdict}
            <BigButton size="xl" variant={failed ? 'primary' : 'light'} className={failed ? '' : ride.done ? 'bd-auto-next' : 'bd-auto-next onward'} onClick={next}>
              {nextLabel}
            </BigButton>
          </>
        ) : (
          <Answers questionId={question.id} onAnswer={answer} />
        )}
      </div>
    </div>
  );
}
