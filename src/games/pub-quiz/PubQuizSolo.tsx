import { useEffect, useState } from 'react';
import BigButton from '../../components/BigButton';
import { getLang, t } from '../../i18n';
import { celebrate, sfx } from '../../lib/fx';
import { useCrewButton, useTurnBubble } from '../../lib/turn';
import { useApp } from '../../state/AppState';
import SoloEnd from '../solo/SoloEnd';
import type { GameProps } from '../types';
import { addSides, buzz, dropSides, judge, questionAt, sideAfter, skip, type Quiz, type Side } from './logic';
import { Board, End, LevelDots, ModeLine, QuestionText, SETUP_NAMES, textOf, topicOf, VerdictFlash } from './PubQuiz';
import { useQuizSetup } from './QuizSetup';

/** How long a verdict shows (.pq-verdict in global.css): the buttons stay locked until it is gone. */
const VERDICT_MS = 1700;

/**
 * Pub Quiz on one phone: it asks, you think of the answer, look, and say honestly if you knew it.
 * With a crew, the questions go round: each one is for whoever is on, and each scores their own.
 */
export default function PubQuizSolo({ players, exit }: GameProps) {
  const known = useApp().knows('pub-quiz');
  const quiz = useQuizSetup(SETUP_NAMES);
  const [q, setQ] = useState<Quiz | null>(null);
  // Whose question it is (a side); null: the first one's.
  const [turn, setTurn] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (!locked) return;
    const id = window.setTimeout(() => setLocked(false), VERDICT_MS);
    return () => window.clearTimeout(id);
  }, [locked]);
  const group = players.length > 1;
  const crew: Side[] = players.map((p) => ({ id: p.id, name: p.name, color: p.color, members: [p.id] }));
  // Sides that are out get no more questions.
  const live = q ? q.sides.filter((s) => !q.out?.includes(s.id)) : [];
  const on = live.find((s) => s.id === turn) ?? live[0];
  // The crew button stays during the quiz: someone added plays from the next question on, someone taken out is gone at once.
  useCrewButton(q?.phase === 'over' ? null : 'crew');
  const crewKey = players.map((p) => p.id).join();
  useEffect(() => {
    if (!q || q.phase === 'over') return;
    const left = dropSides(q, players.map((p) => p.id));
    if (on && !left.sides.includes(on)) setTurn(sideAfter(q.sides, on.id, (s) => left.sides.includes(s) && !left.out?.includes(s.id)));
    setQ(group ? addSides(left, crew) : left);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crewKey]);
  useTurnBubble(group && on && q?.phase !== 'over' ? players.find((p) => p.id === on.id) : null);
  const over = q?.phase === 'over';
  const score = q?.scores[q.sides[0].id] ?? 0;
  const won = !!q && score * 2 >= q.deck.length;
  useEffect(() => {
    if (over && (won || group)) celebrate();
  }, [over, won, group]);

  const start = () => {
    const sides = group ? crew : [{ id: 'me', name: t('You'), color: 'var(--accent)', members: ['me'] }];
    // Premium checked as the quiz starts.
    setQ(quiz.start(sides));
    setTurn(null);
    setShown(false);
    setLocked(false);
  };

  if (!q) {
    return (
      <div className="bd">
        <div className="bd-head">
          <span className="kicker">{group ? t('One phone, turn by turn') : t('Alone against the quiz')}</span>
          <h2 className="bd-title big">{t('Pub Quiz')}</h2>
          {!known && <p className="lead">{t('Think of the answer, then look, and say honestly if you knew it.')}</p>}
        </div>
        {quiz.pickView}
        <h3 className="section-title">{t('How hard?')}</h3>
        {quiz.levelsView}
        {quiz.premiumView}
        <div className="sticky-action">
          <BigButton size="xl" disabled={!quiz.available} onClick={start}>
            {t('Start the quiz')}
          </BigButton>
        </div>
      </div>
    );
  }

  if (over && group) return <End q={q} onNew={() => setQ(null)} />;
  if (over)
    return (
      <SoloEnd
        game="pub-quiz"
        won={won}
        kicker={t('Quiz over')}
        title={q.rules ? t('{n} points', { n: score }) : t('{n} of {m} right', { n: score, m: q.deck.length })}
        onAgain={() => setQ(null)}
        exit={exit}
      />
    );

  const lang = getLang();
  const item = questionAt(q, q.at);
  const next = (knew: boolean) => {
    const judged = judge(buzz(q, on.id), knew);
    // Not known: no second try alone, on to the next one (the cross still shows).
    setQ(knew ? judged : { ...skip(judged), verdict: judged.verdict });
    setTurn(sideAfter(q.sides, on.id, (s) => !judged.out?.includes(s.id)));
    setShown(false);
    setLocked(true);
  };
  return (
    <div className="pq fill">
      <VerdictFlash q={q} />
      <Board q={q} turn={group ? on.id : undefined} />
      {/* Once the answer shows, the player says how it went, not the clock. */}
      <ModeLine q={q} onTimeUp={() => !shown && next(false)} />
      <div className="pq-card" key={q.at}>
        <div className="pq-meta">
          <span>
            {t('Question {n} of {m}', { n: q.at + 1, m: q.deck.length })}: {topicOf(item)}
          </span>
          <LevelDots level={item.level} />
        </div>
        <QuestionText text={textOf(item, lang)} topic={item.topic} />
        {/* There from the start, unseen: the card doesn't grow when it shows. */}
        <p className="pq-answer" style={shown ? undefined : { visibility: 'hidden' }} aria-hidden={!shown}>
          <span>{t('Answer')}</span> {textOf(item, lang, 'a')}
        </p>
      </div>
      <div className="pq-judge">
        {shown ? (
          // Keyed: unkeyed, React reuses the "Show answer" button for the first one, and it fades from green to red.
          <>
            <BigButton key="no" variant="danger" onClick={() => next(false)}>
              {t('Didn’t know')}
            </BigButton>
            <BigButton key="yes" onClick={() => next(true)}>{t('Knew it')}</BigButton>
          </>
        ) : (
          <BigButton
            key="show"
            className="pq-show"
            // Not `disabled`: that greys the button out, then it turns green again. Looks the same, just ignores taps.
            onClick={() => {
              if (locked) return;
              sfx.tick();
              setShown(true);
            }}
          >
            {t('Show answer')}
          </BigButton>
        )}
      </div>
    </div>
  );
}
