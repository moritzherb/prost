import { useState } from 'react';
import BigButton from '../../components/BigButton';
import Sheet from '../../components/Sheet';
import Stepper from '../../components/Stepper';
import { t, tx } from '../../i18n';
import { savePreset } from '../../premium/presets';
import { BONUSES, TARGET, type Bonus, type Pose, type Rules } from './logic';
import { cleanRules, MAX_BONUSES, TARGETS } from './premium';

/** The poses a bonus can ask for (the two sides count as one, as on the bonus card). */
const POSES: { id: Pose; name: string }[] = [
  { id: 'side', name: tx('Sider') },
  { id: 'back', name: tx('Razorback') },
  { id: 'standing', name: tx('Trotter') },
  { id: 'snout', name: tx('Snouter') },
  { id: 'jowl', name: tx('Leaning Jowler') },
];
const newId = () => `sw-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Make or change a challenge: your own bonus throws (so many pigs in these poses within a turn
 * earn so many points) and the points to win. Saved on this phone (presets).
 */
export default function RulesEditor({ initial, onDone }: { initial: { id: string | null; name: string; rules: Rules }; onDone: (saved: { id: string; rules: Rules } | null) => void }) {
  const [name, setName] = useState(initial.name);
  const [target, setTarget] = useState(initial.rules.target ?? TARGET);
  const [bonuses, setBonuses] = useState<Bonus[]>(initial.rules.bonuses ?? BONUSES.slice(0, 3));
  const [full, setFull] = useState(false);
  const rules = cleanRules({ target, risk: initial.rules.risk, bonuses });
  const valid = !!name.trim() && (rules.bonuses?.length ?? 0) === bonuses.length && bonuses.length > 0;
  const setBonus = (i: number, b: Bonus) => setBonuses(bonuses.map((x, j) => (j === i ? b : x)));

  const save = () => {
    const id = initial.id ?? newId();
    if (savePreset({ v: 1, id, game: 'schweinerei', kind: 'rules', name, data: rules, updatedAt: Date.now() })) onDone({ id, rules });
    else setFull(true);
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
        {full && (
          <p className="paywall-status error" role="alert">
            {t('That’s the most this phone keeps. Delete one to save another.')}
          </p>
        )}
        <input className="friends-input preset-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Name')} maxLength={40} aria-label={t('Name')} />
        <Stepper label={t('Points to win')} value={target} min={TARGETS.min} max={TARGETS.max} step={TARGETS.step} name={String} onChange={setTarget} />
        <h3 className="section-title">{t('Bonus throws ({n} of {max})', { n: bonuses.length, max: MAX_BONUSES })}</h3>
        {bonuses.map((b, i) => (
          <div key={i} className="panel nf-opts no-rounds sw-bonus-edit">
            <Stepper label={t('Pigs')} value={b.count} min={1} max={10} name={String} onChange={(count) => setBonus(i, { ...b, count })} />
            <div className="nf-opt pt-setting" role="group" aria-label={t('In these poses')}>
              {POSES.map((p) => {
                const on = b.poses.includes(p.id);
                const poses: Pose[] = p.id === 'side' ? ['side', 'side-dot'] : [p.id];
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    className={`nf-pill${on ? ' on' : ''}`}
                    onClick={() => setBonus(i, { ...b, poses: on ? b.poses.filter((x) => !poses.includes(x)) : [...b.poses, ...poses] })}
                  >
                    {t(p.name)}
                  </button>
                );
              })}
            </div>
            <Stepper label={t('Bonus')} value={b.points} min={5} max={50} step={5} name={(n) => `+${n}`} onChange={(points) => setBonus(i, { ...b, points })} />
            <button type="button" className="text-btn bad" disabled={bonuses.length <= 1} onClick={() => setBonuses(bonuses.filter((_, j) => j !== i))}>
              {t('Take this bonus out')}
            </button>
          </div>
        ))}
        <BigButton variant="glass" disabled={bonuses.length >= MAX_BONUSES} onClick={() => setBonuses([...bonuses, { count: 2, poses: ['back'], points: 10 }])}>
          {t('Add a bonus throw')}
        </BigButton>
      </div>
    </Sheet>
  );
}
