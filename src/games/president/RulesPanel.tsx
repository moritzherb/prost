import { useState } from 'react';
import Stepper from '../../components/Stepper';
import { t } from '../../i18n';
import Collection, { LooksRow } from '../../premium/Collection';
import { Locked } from '../../premium/PremiumLock';
import { ModeSeg, setupCleaner, useMay, type Setup } from '../../premium/RulesBits';
import { cleanPresident, EXCHANGE, type PresidentRules } from './premium';

export type PresidentSetup = Setup<PresidentRules>;
export const cleanSetup = setupCleaner(cleanPresident);

/** The host's President rules: mode, the card exchange, looks. */
export default function RulesPanel({ setup, onChange }: { setup: PresidentSetup; onChange: (s: PresidentSetup) => void }) {
  const may = useMay();
  const [looks, setLooks] = useState(false);
  const rules = setup.rules;
  const set = (r: Partial<PresidentRules>) => onChange({ rules: { ...rules, ...r } });
  const mode = may('president.modes') ? rules.mode : 'classic';
  return (
    <>
      <section className="section">
        <h3 className="section-title">{t('Mode')}</h3>
        <ModeSeg
          value={mode}
          feature="president.modes"
          modes={[
            { id: 'classic', name: t('Classic') },
            { id: 'chaos', name: t('Chaos') },
            { id: 'reverse', name: t('Reverse') },
          ]}
          onPick={(m) => set({ mode: m })}
        />
        <p className="nf-opt-note on">
          {mode === 'chaos'
            ? t('Four of a kind start a revolution: low beats high until the round ends (another four of a kind turns it back).')
            : mode === 'reverse'
              ? t('Low beats high: the 7 is the best card, the Ace the worst.')
              : t('The classic rules.')}
        </p>
      </section>

      <section className="section">
        <h3 className="section-title">{t('Card exchange')}</h3>
        {may('president.rules') ? (
          <>
            <div className="panel nf-opts">
              <Stepper label={t('Cards handed over')} value={rules.exchange} min={EXCHANGE.min} max={EXCHANGE.max} name={(n) => (n ? String(n) : t('No exchange'))} onChange={(exchange) => set({ exchange })} />
            </div>
            <p className="nf-opt-note on">{t('The worst-placed player hands over this many best cards, the second-worst one fewer; the best-placed give the same number back.')}</p>
          </>
        ) : (
          <Locked feature="president.rules" locked className="preset-locked">
            <span className="preset-locked-title">{t('How many cards change hands')}</span>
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
