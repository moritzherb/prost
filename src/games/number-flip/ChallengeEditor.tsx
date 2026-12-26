import { useState } from 'react';
import BigButton from '../../components/BigButton';
import Sheet from '../../components/Sheet';
import { t } from '../../i18n';
import { savePreset } from '../../premium/presets';
import { rollDie } from './logic';
import { cleanChallenge, MAX_ROLLS, SIZES, type Challenge } from './premium';

const FACES = [1, 2, 3, 4, 5, 6];
const newId = () => `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Make or change a challenge: its name, the box, the level and the dice in order. Dice go in two
 * taps (first die, second die); a tap on a pair takes it out. Saved on this phone (presets).
 */
export default function ChallengeEditor({ initial, onDone }: { initial: { id: string | null; name: string; challenge: Challenge }; onDone: (savedId: string | null) => void }) {
  const [name, setName] = useState(initial.name);
  const [c, setC] = useState(initial.challenge);
  const [first, setFirst] = useState<number | null>(null);
  const [full50, setFull50] = useState(false);
  const valid = !!name.trim() && cleanChallenge(c) != null;
  const full = c.rolls.length >= MAX_ROLLS;

  const add = (n: number) => {
    if (full) return;
    if (first == null) return setFirst(n);
    setC({ ...c, rolls: [...c.rolls, [first, n]] });
    setFirst(null);
  };

  const save = () => {
    const id = initial.id ?? newId();
    if (savePreset({ v: 1, id, game: 'number-flip', kind: 'challenge', name, data: c, updatedAt: Date.now() })) onDone(id);
    else setFull50(true);
  };

  return (
    <Sheet
      open
      tall
      onClose={() => onDone(null)}
      title={initial.id ? t('Change the challenge') : t('New challenge')}
      closeLabel={t('Cancel')}
      action={
        <BigButton disabled={!valid} onClick={save}>
          {t('Save')}
        </BigButton>
      }
    >
      <div className="nf-editor">
        {full50 && (
          <p className="paywall-status error" role="alert">
            {t('That’s the most challenges this phone keeps. Delete one to save another.')}
          </p>
        )}
        <input enterKeyHint="done" className="friends-input preset-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Name')} maxLength={40} aria-label={t('Name')} />

        <div className="nf-opt" role="radiogroup" aria-label={t('Box')}>
          <span className="nf-opt-label">{t('Box')}</span>
          {Array.from({ length: SIZES.max - SIZES.min + 1 }, (_, i) => SIZES.min + i).map((n) => (
            <button key={n} type="button" role="radio" aria-checked={c.size === n} className={`nf-pill sm${c.size === n ? ' on' : ''}`} onClick={() => setC({ ...c, size: n })}>
              {n}
            </button>
          ))}
        </div>
        <div className="nf-opt" role="radiogroup" aria-label={t('Level')}>
          <span className="nf-opt-label">{t('Level')}</span>
          {(['normal', 'hard'] as const).map((l) => (
            <button key={l} type="button" role="radio" aria-checked={c.level === l} className={`nf-pill${c.level === l ? ' on' : ''}`} onClick={() => setC({ ...c, level: l })}>
              {l === 'hard' ? t('Hard') : t('Normal')}
            </button>
          ))}
        </div>

        <h3 className="section-title">{t('Dice, in order ({n} of {max})', { n: c.rolls.length, max: MAX_ROLLS })}</h3>
        <div className="nf-rolls" aria-live="polite">
          {c.rolls.length === 0 && <p className="preset-empty">{t('Tap two dice below to add a roll.')}</p>}
          {c.rolls.map(([a, b], i) => (
            <button key={i} type="button" className="nf-roll" aria-label={t('Roll {n}: {a} and {b}. Tap to take it out.', { n: i + 1, a, b })} onClick={() => setC({ ...c, rolls: c.rolls.filter((_, j) => j !== i) })}>
              {a}·{b}
            </button>
          ))}
          {first != null && <span className="nf-roll half">{first}·?</span>}
        </div>
        <div className="nf-diepad" role="group" aria-label={first == null ? t('First die') : t('Second die')}>
          {FACES.map((n) => (
            <button key={n} type="button" className="nf-pill" disabled={full} aria-label={String(n)} onClick={() => add(n)}>
              {n}
            </button>
          ))}
        </div>
        <div className="preset-actions">
          <BigButton variant="glass" disabled={full} onClick={() => setC({ ...c, rolls: [...c.rolls, ...Array.from({ length: Math.min(10, MAX_ROLLS - c.rolls.length) }, () => [rollDie(), rollDie()] as [number, number])] })}>
            {t('Add 10 random')}
          </BigButton>
          <BigButton variant="glass" disabled={!c.rolls.length} onClick={() => setC({ ...c, rolls: [] })}>
            {t('Clear')}
          </BigButton>
        </div>
      </div>
    </Sheet>
  );
}
