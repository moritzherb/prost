import { useEffect, useState } from 'react';
import Alert from '../../components/Alert';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import PickTwo, { pickedOf } from '../../components/PickTwo';
import WhoStarts from '../../components/WhoStarts';
import { t } from '../../i18n';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { pick } from '../../lib/random';
import { useTapGuard } from '../../lib/tapGuard';
import { useCrewButton, usePlaying, useResetButton } from '../../lib/turn';
import { useApp, type Player } from '../../state/AppState';
import type { GameProps } from '../types';
import { ANSWERS, answersReady, giveHint, hintProblem, hintsLeft, judge, matchWinner, MAX_ANSWER, MAX_HINT, MAX_HINTS, newRound, type HintProblem, type Round, type Seat } from './logic';
import './TwentyWords.css';

const PROBLEM: Record<HintProblem, () => string> = {
  empty: () => t('Type a hint first.'),
  words: () => t('One word only.'),
  repeat: () => t('That hint was already given this round.'),
  answer: () => t('That’s the answer itself.'),
};

export default function TwentyWords({ players, exit }: GameProps) {
  const known = useApp().knows('twenty-words');
  const [pair, setPair] = useState<string[]>(() => players.slice(0, 2).map((p) => p.id));
  const [starterId, setStarterId] = useState<string | undefined>(() => pick(players.slice(0, 2))?.id);
  const two = pickedOf(players, pair);
  // The two rounds of the match: the first one played and the one going on.
  const [first, setFirst] = useState<Seat | null>(null);
  const [done, setDone] = useState<Round[]>([]);
  const [round, setRound] = useState<Round | null>(null);
  const [answers, setAnswers] = useState<string[]>(() => Array.from({ length: ANSWERS }, () => ''));
  const [hint, setHint] = useState('');
  // The first round is over and the phone goes to the other player.
  const [between, setBetween] = useState(false);
  const [asking, setAsking] = useState(false);
  // Right and Wrong come up where Give hint was.
  const guard = useTapGuard();
  const started = first != null;
  usePlaying(started);
  useCrewButton(started ? null : 'crew');
  useResetButton(started && done.length < 2 ? () => setAsking(true) : null);
  const over = done.length === 2;
  useEffect(() => {
    if (over) celebrate();
  }, [over]);

  const restart = () => {
    setFirst(null);
    setDone([]);
    setRound(null);
    setAnswers(Array.from({ length: ANSWERS }, () => ''));
    setHint('');
    setBetween(false);
  };

  if (!started || two.length < 2) {
    const starter = two.find((p) => p.id === starterId) ?? two[0];
    return (
      <div className="bd">
        {players.length > 2 && <PickTwo players={players} picked={pair} onChange={setPair} />}
        {two.length === 2 && (
          <WhoStarts players={two} starterId={starter?.id} onPick={setStarterId} lead={!known && t('Whoever starts gives the hints first. Then you swap.')} />
        )}
        <div className="sticky-action">
          <BigButton size="xl" disabled={two.length < 2} onClick={() => setFirst(two[1]?.id === starter?.id ? 1 : 0)}>
            {two.length < 2 ? t('Pick two players') : t('Let’s go')}
          </BigButton>
        </div>
      </div>
    );
  }

  // Over every screen of the match: the bar's button is there on all of them.
  const ask = asking && (
    <Alert
      title={t('Start over?')}
      text={t('Both rounds start again.')}
      action={t('Start over')}
      onConfirm={() => {
        setAsking(false);
        restart();
      }}
      onCancel={() => setAsking(false)}
    />
  );
  const hinterSeat: Seat = done.length === 0 ? first : first === 0 ? 1 : 0;
  const hinter = two[hinterSeat];
  const guesser = two[hinterSeat === 0 ? 1 : 0];

  if (over) {
    const w = matchWinner(done[0], done[1]);
    return (
      <div className="bd">
        <div className="bd-head center">
          <span className="kicker">{t('20 Words or Less')}</span>
          <h2 className="bd-title big">{w === 'draw' ? t('A draw') : t('{name} wins', { name: two[w].name })}</h2>
        </div>
        <section className="panel">
          <h3 className="section-title">{t('Hints needed')}</h3>
          <div className="ftd-tally">
            {done.map((r) => (
              <div key={r.hinter} className="ftd-tally-row">
                <span className="ftd-tally-name">{t('{name} gave the hints', { name: two[r.hinter].name })}</span>
                <span className="ftd-tally-num">{r.bust ? t('Over 20') : r.hints.length}</span>
              </div>
            ))}
          </div>
        </section>
        <Finished game="twenty-words" players={two} end />
        <EndActions again={restart} exit={exit} />
      </div>
    );
  }

  if (between)
    return (
      <>
        <Between r={done[0]} hinter={hinter} guesser={guesser} onNext={() => setBetween(false)} />
        {ask}
      </>
    );

  if (!round) {
    const ready = answersReady(answers);
    return (
      <div className="bd tw">
        <div className="bd-head">
          <h2 className="bd-title">{t('{name}: your seven answers', { name: hinter.name })}</h2>
          <p className="lead">{t('{name}, don’t look. They’re guessed in this order.', { name: guesser.name })}</p>
        </div>
        <ol className="tw-answers">
          {answers.map((a, i) => (
            <li key={i}>
              <input
                className="friends-input tw-input"
                value={a}
                maxLength={MAX_ANSWER}
                enterKeyHint={i < ANSWERS - 1 ? 'next' : 'done'}
                autoComplete="off"
                aria-label={t('Answer {n}', { n: i + 1 })}
                placeholder={t('Answer {n}', { n: i + 1 })}
                onChange={(e) => setAnswers(answers.map((x, j) => (j === i ? e.target.value : x)))}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || i === ANSWERS - 1) return;
                  e.preventDefault();
                  e.currentTarget.closest('ol')?.querySelectorAll('input')[i + 1]?.focus();
                }}
              />
            </li>
          ))}
        </ol>
        <div className="sticky-action">
          <BigButton
            size="xl"
            disabled={!ready}
            onClick={() => {
              setRound(newRound(hinterSeat, answers));
              setAnswers(Array.from({ length: ANSWERS }, () => ''));
            }}
          >
            {t('Start the round')}
          </BigButton>
        </div>
        {ask}
      </div>
    );
  }

  const r = round;
  const problem = hint ? hintProblem(r, hint) : null;
  const send = () => {
    if (hintProblem(r, hint)) return buzz(20);
    sfx.tick();
    guard.mark();
    setRound(giveHint(r, hint));
    setHint('');
  };
  const finish = (next: Round) => {
    if (next.phase === 'done') {
      setDone([...done, next]);
      setRound(null);
      setBetween(done.length === 0);
    } else setRound(next);
  };

  return (
    <div className="bd tw">
      <div className="tw-top">
        <span className="kicker">{t('Answer {n} of {total}', { n: Math.min(r.at + 1, ANSWERS), total: ANSWERS })}</span>
        <span className={`tw-left${hintsLeft(r) <= 3 ? ' low' : ''}`}>{t('Hints: {n} of {total}', { n: r.hints.length, total: MAX_HINTS })}</span>
      </div>
      <div className="tw-meter" aria-hidden="true">
        <span style={{ transform: `scaleX(${r.hints.length / MAX_HINTS})` }} />
      </div>
      <section className="panel tw-card">
        <span className="kicker">{t('{name} sees this, {other} guesses', { name: hinter.name, other: guesser.name })}</span>
        <p className="tw-answer">{r.answers[r.at]}</p>
      </section>
      {r.phase === 'hint' ? (
        <>
          <input
            className="friends-input tw-input"
            value={hint}
            maxLength={MAX_HINT}
            enterKeyHint="send"
            autoComplete="off"
            autoCapitalize="none"
            aria-label={t('Your hint (one word)')}
            placeholder={t('Your hint (one word)')}
            onChange={(e) => setHint(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && send()}
          />
          <p className={`tw-problem${problem ? ' on' : ''}`} aria-live="polite">
            {problem ? PROBLEM[problem]() : t('Say it out loud, then tap Give hint.')}
          </p>
          <div className="sticky-action">
            <BigButton size="xl" disabled={!hint.trim() || !!problem} onClick={send}>
              {t('Give hint')}
            </BigButton>
          </div>
        </>
      ) : (
        <>
          <p className="tw-said center">
            {t('Hint {n}: {hint}', { n: r.hints.length, hint: r.hints[r.hints.length - 1] })}
          </p>
          <div className="sticky-action tw-judge">
            <BigButton size="lg" variant="glass" onClick={() => guard.ready() && finish(judge(r, false))}>
              {t('Wrong')}
            </BigButton>
            <BigButton
              size="lg"
              onClick={() => {
                if (!guard.ready()) return;
                sfx.pop();
                finish(judge(r, true));
              }}
            >
              {t('Right')}
            </BigButton>
          </div>
        </>
      )}
      {ask}
    </div>
  );
}

/** After the first round: how it went, and the phone goes to the other player. */
function Between({ r, hinter, guesser, onNext }: { r: Round; hinter: Player; guesser: Player; onNext: () => void }) {
  return (
    <div className="bd">
      <div className="bd-head center">
        <span className="kicker">{t('Round 1 of 2')}</span>
        <h2 className="bd-title">{r.bust ? t('More than 20 hints: round lost') : t('All seven in {n} hints', { n: r.hints.length })}</h2>
        <p className="lead">{t('Now {name} gives the hints and {other} guesses.', { name: hinter.name, other: guesser.name })}</p>
      </div>
      <div className="sticky-action">
        <BigButton size="xl" onClick={onNext}>
          {t('Pass the phone to {name}', { name: hinter.name })}
        </BigButton>
      </div>
    </div>
  );
}
