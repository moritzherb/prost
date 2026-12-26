import { useState } from 'react';
import Stepper from '../../components/Stepper';
import { t } from '../../i18n';
import { rankLabel } from '../../lib/cards';
import Collection, { LooksRow } from '../../premium/Collection';
import { Locked } from '../../premium/PremiumLock';
import { ModeSeg, useMay } from '../../premium/RulesBits';
import { loserValues } from './logic';
import { CLASSIC_ARSCH, cleanArsch, LIMITS, type ArschRules } from './premium';

export interface ArschSetup {
  rules: ArschRules;
}

export const cleanSetup = (raw: unknown): ArschSetup => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<ArschSetup>;
  return { rules: cleanArsch(r.rules) };
};

const VALUES = [7, 8, 9, 10, 11, 12, 13, 14];

/** "4× J" or "4× J or 4× Q": what makes the Fool under these rules. */
export const loserText = (r: ArschRules) => loserValues(r).map((v) => `${r.count}× ${rankLabel(v)}`).join(` ${t('or')} `);

/** The host's Fool rules: mode, what makes the Fool, four of a kind and looks. */
export default function RulesPanel({ setup, onChange }: { setup: ArschSetup; onChange: (s: ArschSetup) => void }) {
  const may = useMay();
  const [looks, setLooks] = useState(false);
  const rules = setup.rules;
  const set = (r: Partial<ArschRules>) => onChange({ rules: { ...rules, ...r } });
  const mode = may('arschloch.modes') ? rules.mode : 'classic';
  return (
    <>
      <section className="section">
        <h3 className="section-title">{t('Mode')}</h3>
        <ModeSeg
          value={mode}
          feature="arschloch.modes"
          modes={[
            { id: 'classic', name: t('Classic') },
            { id: 'double', name: t('Double Trouble') },
            { id: 'nomercy', name: t('No Mercy') },
          ]}
          onPick={(m) => set({ mode: m })}
        />
      </section>

      <section className="section">
        <h3 className="section-title">{t('Rules')}</h3>
        {may('arschloch.rules') ? (
          <>
            <div className="panel nf-opts">
              <div className="nf-opt wrap" role="radiogroup" aria-label={t('Makes the Fool')}>
                <span className="nf-opt-label">{t('Makes the Fool')}</span>
                {VALUES.map((v) => (
                  <button key={v} type="button" role="radio" aria-checked={rules.loser === v} className={`nf-pill sm${rules.loser === v ? ' on' : ''}`} onClick={() => set({ loser: v })}>
                    {rankLabel(v)}
                  </button>
                ))}
              </div>
              <div className="nf-opt" role="radiogroup" aria-label={t('How many of them')}>
                <span className="nf-opt-label">{t('How many of them')}</span>
                {LIMITS.count.map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={rules.count === n} className={`nf-pill${rules.count === n ? ' on' : ''}`} onClick={() => set({ count: n })}>
                    {n}
                  </button>
                ))}
              </div>
              <Stepper label={t('Four of a kind hand out')} value={rules.quadSips} min={LIMITS.quadSips.min} max={LIMITS.quadSips.max} name={(n) => (n === 1 ? t('1 sip') : t('{n} sips', { n }))} onChange={(quadSips) => set({ quadSips })} />
            </div>
            <button type="button" className="text-btn" onClick={() => onChange({ rules: { ...CLASSIC_ARSCH, mode: rules.mode } })}>
              {t('Back to the classic rules')}
            </button>
          </>
        ) : (
          <Locked feature="arschloch.rules" locked className="preset-locked">
            <span className="preset-locked-title">{t('What makes the Fool, what four of a kind hand out')}</span>
          </Locked>
        )}
      </section>

      <section className="section">
        <LooksRow categories={['card-back', 'table']} title={t('Cards & table')} onClick={() => setLooks(true)} />
        <Collection open={looks} onClose={() => setLooks(false)} categories={['card-back', 'table']} title={t('Cards & table')} />
      </section>
    </>
  );
}
