import { useState } from 'react';
import BigButton from '../../components/BigButton';
import Sheet from '../../components/Sheet';
import { t, tx } from '../../i18n';
import { savePreset } from '../../premium/presets';
import { QUESTIONS, type QuestionId } from './logic';
import { classicQuestions, cleanRide, MAX_QUESTIONS, type CustomRide, type RideLength, type Road } from './premium';

const ROAD_NAME: Record<Road, string> = { classic: tx('Classic'), diamond: tx('Diamond'), zigzag: '1-2-1-2-1' };
const LENGTH_NAME: Record<RideLength, string> = { short: tx('Short'), classic: tx('Classic'), long: tx('Long') };
/** Cards in hand a question needs first (as premium.ts checks). */
const NEEDS: Record<QuestionId, number> = { color: 0, 'higher-lower': 1, 'have-it': 1, 'inside-outside': 2, suit: 0 };
const newId = () => `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Make or change a custom ride: its name, road and length, on the classic road which questions in
 * which order, and what a miss does. Saved on this phone (presets).
 */
export default function RideEditor({ initial, onDone }: { initial: { id: string | null; name: string; ride: CustomRide }; onDone: (saved: { id: string; ride: CustomRide } | null) => void }) {
  const [name, setName] = useState(initial.name);
  const [ride, setRide] = useState<CustomRide>(initial.ride);
  const [full, setFull] = useState(false);
  const questions = ride.questions ?? classicQuestions(ride.length);
  const valid = !!name.trim() && cleanRide(ride) != null;

  const save = () => {
    const id = initial.id ?? newId();
    const clean = cleanRide(ride)!;
    if (savePreset({ v: 1, id, game: 'bus-driver', kind: 'ride', name, data: clean, updatedAt: Date.now() })) onDone({ id, ride: clean });
    else setFull(true);
  };

  const pills = <T extends string>(label: string, options: readonly T[], value: T, names: Record<T, string>, pick: (v: T) => void) => (
    <div className="nf-opt" role="radiogroup" aria-label={label}>
      <span className="nf-opt-label">{label}</span>
      {options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} className={`nf-pill${value === o ? ' on' : ''}`} onClick={() => pick(o)}>
          {t(names[o])}
        </button>
      ))}
    </div>
  );

  return (
    <Sheet
      open
      tall
      onClose={() => onDone(null)}
      title={initial.id ? t('Change the ride') : t('New ride')}
      closeLabel={t('Cancel')}
      action={
        <BigButton disabled={!valid} onClick={save}>
          {t('Save')}
        </BigButton>
      }
    >
      <div className="nf-editor">
        {full && (
          <p className="paywall-status error" role="alert">
            {t('That’s the most rides this phone keeps. Delete one to save another.')}
          </p>
        )}
        <input className="friends-input preset-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Name')} maxLength={40} aria-label={t('Name')} />
        {pills(t('Road'), ['classic', 'diamond', 'zigzag'] as const, ride.road, ROAD_NAME, (road) => setRide({ ...ride, road, questions: road === 'classic' ? ride.questions : undefined }))}
        {pills(t('Length'), ['short', 'classic', 'long'] as const, ride.length, LENGTH_NAME, (length) => setRide({ ...ride, length, questions: undefined }))}

        {ride.road === 'classic' && (
          <>
            <h3 className="section-title">{t('Questions, in order ({n} of {max})', { n: questions.length, max: MAX_QUESTIONS })}</h3>
            <div className="nf-rolls">
              {questions.map((id, i) => (
                <button key={i} type="button" className="nf-roll" aria-label={t('Question {n}: {q}. Tap to take it out.', { n: i + 1, q: t(QUESTIONS.find((q) => q.id === id)!.title) })} onClick={() => setRide({ ...ride, questions: questions.filter((_, j) => j !== i) })}>
                  {i + 1}. {t(QUESTIONS.find((q) => q.id === id)!.title)}
                </button>
              ))}
            </div>
            <div className="preset-actions">
              {QUESTIONS.map((q) => (
                <BigButton key={q.id} variant="glass" disabled={questions.length >= MAX_QUESTIONS || questions.length < NEEDS[q.id]} onClick={() => setRide({ ...ride, questions: [...questions, q.id] })}>
                  {t('+ {q}', { q: t(q.title) })}
                </BigButton>
              ))}
            </div>
            <p className="nf-opt-note on">{t('Higher or lower needs one card before it, inside or outside two.')}</p>
            {pills(t('A miss'), ['start', 'stay'] as const, ride.onWrong, { start: tx('Back to the start'), stay: tx('Same question again') }, (onWrong) => setRide({ ...ride, onWrong }))}
          </>
        )}
      </div>
    </Sheet>
  );
}
