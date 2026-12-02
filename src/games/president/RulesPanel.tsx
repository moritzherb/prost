import { useState } from 'react';
import Stepper from '../../components/Stepper';
import { t } from '../../i18n';
import Collection from '../../premium/Collection';
import { Locked } from '../../premium/PremiumLock';
import PresetShelf from '../../premium/PresetShelf';
import { savePreset } from '../../premium/presets';
import { joinTour, splitTour, withTour } from '../../premium/tournament';
import { ModeSeg, TourSeg, useMay } from '../../premium/RulesBits';
import { cleanPresident, EXCHANGE, type PresidentRules } from './premium';

export interface PresidentSetup {
  rules: PresidentRules;
  id?: string;
}

export const cleanSetup = (raw: unknown): PresidentSetup => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<PresidentSetup>;
  return { rules: cleanPresident(r.rules), id: typeof r.id === 'string' ? r.id : undefined };
};

const SPEC = { game: 'president', kind: 'rules', data: (raw: unknown) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? cleanPresident(raw) : null) };

/** The host's President rules: mode, the card exchange, presets, tournament and looks. */
export default function RulesPanel({ setup, onChange }: { setup: PresidentSetup; onChange: (s: PresidentSetup) => void }) {
  const may = useMay();
  // A rule set brings its tournament length (`tour`, saved since batch 7); an older one keeps the length picked now.
  const pick = (data: Parameters<typeof splitTour>[0], id: string) => {
    const x = splitTour(data);
    const p = x.rules as PresidentRules;
    onChange({ rules: { ...p, rounds: x.tour ?? setup.rules.rounds }, id });
  };
  const [looks, setLooks] = useState(false);
  const rules = setup.rules;
  const set = (r: Partial<PresidentRules>) => onChange({ id: undefined, rules: { ...rules, ...r } });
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
            <div className="panel nf-opts no-rounds">
              <Stepper label={t('Cards handed over')} value={rules.exchange} min={EXCHANGE.min} max={EXCHANGE.max} name={(n) => (n ? String(n) : t('No exchange'))} onChange={(exchange) => set({ exchange })} />
            </div>
            <p className="nf-opt-note on">{t('The worst-placed player hands over this many best cards, the second-worst one fewer; the best-placed give the same number back.')}</p>
            <PresetShelf
              feature="president.rules"
              spec={withTour(SPEC)}
              picked={setup.id}
              title={t('Rule sets')}
              onPick={(p) => pick(p.data, p.id)}
              onEdit={(p) => {
                if (p) return pick(p.data, p.id);
                const id = `rules-${Date.now().toString(36)}`;
                if (savePreset({ v: 1, id, game: 'president', kind: 'rules', name: t('Our rules'), data: joinTour(rules, rules.rounds), updatedAt: Date.now() })) onChange({ ...setup, id });
              }}
            />
          </>
        ) : (
          <Locked feature="president.rules" locked className="preset-locked">
            <span className="preset-locked-title">{t('How many cards change hands')}</span>
          </Locked>
        )}
      </section>

      <section className="section">
        <TourSeg value={may('president.tournament') ? rules.rounds : 0} feature="president.tournament" unit="rounds" onPick={(rounds) => set({ rounds })} />
        <button type="button" className="text-btn nf-looks" onClick={() => setLooks(true)}>
          {t('Cards & table')}
        </button>
        <Collection open={looks} onClose={() => setLooks(false)} categories={['card-back', 'table']} title={t('Cards & table')} />
      </section>
    </>
  );
}
