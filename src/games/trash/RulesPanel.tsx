import Stepper from '../../components/Stepper';
import { Locked } from '../../premium/PremiumLock';
import { t, tx } from '../../i18n';
import { LooksButton, ModeSeg, RulesBlock, setupCleaner, TourSeg, useMay, type Setup } from '../../premium/RulesBits';
import { CLASSIC_TRASH, cleanTrash, START, type TrashRules } from './premium';

export type TrashSetup = Setup<TrashRules>;
export const cleanSetup = setupCleaner(cleanTrash);
const SPEC = { game: 'trash', kind: 'rules', data: (raw: unknown) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? cleanTrash(raw) : null) };
const JACK_NAME = { dead: tx('Dead card'), wild: tx('Wild'), keep: tx('Wild') };

/** Trash's rules before a match: mode, Jack and King rules, starting slots, presets, tournament and looks. */
export default function RulesPanel({ setup, onChange }: { setup: TrashSetup; onChange: (s: TrashSetup) => void }) {
  const may = useMay();
  const r = setup.rules;
  const set = (x: Partial<TrashRules>) => onChange({ ...setup, id: undefined, rules: { ...r, ...x } });
  const mode = may('trash.modes') ? r.mode : 'classic';
  return (
    <>
      <section className="section">
        <h3 className="section-title">{t('Mode')}</h3>
        <ModeSeg
          value={mode}
          feature="trash.modes"
          modes={[
            { id: 'classic', name: t('Classic') },
            { id: 'speed', name: t('Speed') },
            { id: 'chaos', name: t('Chaos') },
          ]}
          onPick={(m) => set({ mode: m })}
        />
        <p className="nf-opt-note on">
          {mode === 'speed' ? t('A round won costs two slots: the match is over sooner.') : mode === 'chaos' ? t('A Queen you throw away turns the other side’s highest face-up card back down.') : t('The classic rules.')}
        </p>
      </section>

      <RulesBlock title={t('Rules')} feature="trash.rules" locked={t('Jacks and Kings your way')} spec={SPEC} picked={setup.id} current={r} tour={setup.tour} onPick={(rules, id, tour) => onChange({ ...setup, rules: tour === undefined ? { ...rules, start: r.start } : rules, id, tour: tour ?? setup.tour })}>
        <div className="panel nf-opts no-rounds">
          <div className="nf-opt wrap" role="radiogroup" aria-label={t('Jacks')}>
            <span className="nf-opt-label">{t('Jacks')}</span>
            {(['dead', 'wild'] as const).map((j) => (
              <button key={j} type="button" role="radio" aria-checked={r.jack === j} className={`nf-pill${r.jack === j ? ' on' : ''}`} onClick={() => set({ jack: r.jack === j ? CLASSIC_TRASH.jack : j })}>
                {t(JACK_NAME[j])}
              </button>
            ))}
          </div>
          <p className="nf-opt-note on">{r.jack === 'dead' ? t('The Jack is a dead card: it can’t be placed.') : t('The Jack is the joker: it goes into any face-down slot.')}</p>
          <div className="nf-opt wrap" role="radiogroup" aria-label={t('Kings')}>
            <span className="nf-opt-label">{t('Kings')}</span>
            {(['dead', 'wild'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={r.kings === k} className={`nf-pill${r.kings === k ? ' on' : ''}`} onClick={() => set({ kings: r.kings === k ? CLASSIC_TRASH.kings : k })}>
                {k === 'wild' ? t('Wild') : t('Dead card')}
              </button>
            ))}
          </div>
          <p className="nf-opt-note on">{r.kings === 'wild' ? t('Kings are jokers too, like the Jacks.') : t('Kings are dead cards: they can’t be placed.')}</p>
        </div>
        <button type="button" className="text-btn" onClick={() => onChange({ ...setup, id: undefined, rules: { ...CLASSIC_TRASH, mode: r.mode, start: r.start } })}>
          {t('Back to the classic rules')}
        </button>
      </RulesBlock>

      <section className="section">
        <h3 className="section-title">{t('Starting setup')}</h3>
        {may('trash.setup') ? (
          <div className="panel nf-opts no-rounds">
            <Stepper label={t('Slots each')} value={r.start} min={START.min} max={START.max} name={String} onChange={(start) => set({ start })} />
          </div>
        ) : (
          <Locked feature="trash.setup" locked className="preset-locked">
            <span className="preset-locked-title">{t('Start with fewer slots')}</span>
          </Locked>
        )}
      </section>

      <section className="section">
        <TourSeg value={may('trash.tournament') ? setup.tour : 0} feature="trash.tournament" unit="games" onPick={(tour) => onChange({ ...setup, tour })} />
        <LooksButton />
      </section>
    </>
  );
}
