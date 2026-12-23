import { useState } from 'react';
import BigButton from '../../components/BigButton';
import Select from '../../components/Select';
import Sheet from '../../components/Sheet';
import { t, tx } from '../../i18n';
import { savePreset } from '../../premium/presets';
import { QUESTIONS } from './logic';
import { boardLayout, classicQuestions, cleanRide, MAX_QUESTIONS, NEEDS, type CustomRide, type RideLength, type Road } from './premium';

const ROAD_NAME: Record<Road, string> = { classic: tx('Classic'), diamond: tx('Diamond'), zigzag: '1-2-1-2-1' };
const LENGTH_NAME: Record<RideLength, string> = { short: tx('Short'), classic: tx('Classic'), long: tx('Long') };
const newId = () => `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Make or change a custom ride: its name, road and length; on the classic road which questions in
 * which order and what a miss does, on a board road each row's question. Saved on this phone (presets).
 */
export default function RideEditor({ initial, onDone }: { initial: { id: string | null; name: string; ride: CustomRide }; onDone: (saved: { id: string; ride: CustomRide } | null) => void }) {
  const [name, setName] = useState(initial.name);
  const [ride, setRide] = useState<CustomRide>(initial.ride);
  const [full, setFull] = useState(false);
  const questions = ride.questions ?? classicQuestions(ride.length);
  const layout = ride.road === 'classic' ? { rows: [], questions: [] } : boardLayout(ride.road, ride.length, ride.rows);
  const valid = !!name.trim() && cleanRide(ride) != null;

  const save = () => {
    const id = initial.id ?? newId();
    const clean = cleanRide(ride)!;
    if (savePreset({ v: 1, id, game: 'bus-driver', kind: 'ride', name, data: clean, updatedAt: Date.now() })) onDone({ id, ride: clean });
    else setFull(true);
  };

  const pills = <T extends string>(label: string, options: readonly T[], value: T, names: Record<T, string>, pick: (v: T) => void, wrap = false) => (
    <div className={`nf-opt${wrap ? ' wrap' : ''}`} role="radiogroup" aria-label={label}>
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
        <input enterKeyHint="done" className="friends-input preset-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Name')} maxLength={40} aria-label={t('Name')} />
        <div className="panel nf-opts">
          {pills(t('Road'), ['classic', 'diamond', 'zigzag'] as const, ride.road, ROAD_NAME, (road) => setRide({ ...ride, road, questions: road === 'classic' ? ride.questions : undefined, rows: undefined }))}
          {pills(t('Length'), ['short', 'classic', 'long'] as const, ride.length, LENGTH_NAME, (length) => setRide({ ...ride, length, questions: undefined, rows: undefined }))}
        </div>

        {ride.road !== 'classic' && (
          <>
            <h3 className="section-title">{t('Each row’s question, bottom first')}</h3>
            <div className="panel nf-opts">
              {layout.rows.map((cards, i) => (
                <Select
                  key={i}
                  label={t('Row {n}: {cards}', { n: i + 1, cards: cards === 1 ? t('1 card') : t('{n} cards', { n: cards }) })}
                  value={layout.questions[i]}
                  options={[
                    { id: 'color', name: t('Red or black?') },
                    // The bottom row has no card below it to be higher or lower than.
                    { id: 'higher-lower', name: t('Higher or lower?'), disabled: i === 0 },
                  ]}
                  onChange={(q) => setRide({ ...ride, rows: layout.questions.map((x, j) => (j === i ? q : x)) })}
                />
              ))}
            </div>
          </>
        )}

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
            <div className="panel nf-opts">{pills(t('A miss'), ['start', 'stay'] as const, ride.onWrong, { start: tx('Back to the start'), stay: tx('Same question again') }, (onWrong) => setRide({ ...ride, onWrong }), true)}</div>
          </>
        )}
      </div>
    </Sheet>
  );
}
