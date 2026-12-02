import { useState } from 'react';
import Stepper from '../../components/Stepper';
import { t } from '../../i18n';
import { rankLabel } from '../../lib/cards';
import Collection from '../../premium/Collection';
import { Locked } from '../../premium/PremiumLock';
import PresetShelf from '../../premium/PresetShelf';
import { savePreset } from '../../premium/presets';
import { joinTour, splitTour, withTour } from '../../premium/tournament';
import { ModeSeg, TourSeg, useMay } from '../../premium/RulesBits';
import { loserValues } from './logic';
import { CLASSIC_ARSCH, cleanArsch, LIMITS, type ArschRules } from './premium';

export interface ArschSetup {
  rules: ArschRules;
  id?: string;
  tour: number;
}

export const cleanSetup = (raw: unknown): ArschSetup => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<ArschSetup>;
  return { rules: cleanArsch(r.rules), id: typeof r.id === 'string' ? r.id : undefined, tour: [3, 5, 7].includes(r.tour as number) ? (r.tour as number) : 0 };
};

const SPEC = { game: 'arschloch', kind: 'rules', data: (raw: unknown) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? cleanArsch(raw) : null) };
const VALUES = [7, 8, 9, 10, 11, 12, 13, 14];

/** "4× J" or "4× J or 4× Q": what makes the Asshole under these rules. */
export const loserText = (r: ArschRules) => loserValues(r).map((v) => `${r.count}× ${rankLabel(v)}`).join(` ${t('or')} `);

/** The host's Asshole rules: mode, what makes the Asshole, four of a kind, presets, tournament and looks. */
export default function RulesPanel({ setup, onChange }: { setup: ArschSetup; onChange: (s: ArschSetup) => void }) {
  const may = useMay();
  const pick = (data: Parameters<typeof splitTour>[0], id: string) => {
    const x = splitTour(data);
    onChange({ ...setup, rules: x.rules as typeof setup.rules, id, tour: x.tour ?? setup.tour });
  };
  const [looks, setLooks] = useState(false);
  const rules = setup.rules;
  const set = (r: Partial<ArschRules>) => onChange({ ...setup, id: undefined, rules: { ...rules, ...r } });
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
        <p className="nf-opt-note on">
          {mode === 'double'
            ? t('Two values make the Asshole: the one set below and the one above it (the King, with the Ace).')
            : mode === 'nomercy'
              ? t('Every card has to be said higher than the one before. After an Ace, the next player has to turn it over.')
              : t('The classic rules.')}
        </p>
      </section>

      <section className="section">
        <h3 className="section-title">{t('Rules')}</h3>
        {may('arschloch.rules') ? (
          <>
            <div className="panel nf-opts no-rounds">
              <div className="nf-opt wrap" role="radiogroup" aria-label={t('Makes the Asshole')}>
                <span className="nf-opt-label">{t('Makes the Asshole')}</span>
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
            <p className="nf-opt-note on">{t('Now: {cards} make the Asshole. With your own rules, a pile taken up costs at most 10 sips.', { cards: loserText({ ...rules, mode }) })}</p>
            <PresetShelf
              feature="arschloch.rules"
              spec={withTour(SPEC)}
              picked={setup.id}
              title={t('Rule sets')}
              onPick={(p) => pick(p.data, p.id)}
              onEdit={(p) => {
                if (p) return pick(p.data, p.id);
                const id = `rules-${Date.now().toString(36)}`;
                if (savePreset({ v: 1, id, game: 'arschloch', kind: 'rules', name: t('Our rules'), data: joinTour(rules, setup.tour), updatedAt: Date.now() })) onChange({ ...setup, id });
              }}
            />
            <button type="button" className="text-btn" onClick={() => onChange({ ...setup, id: undefined, rules: { ...CLASSIC_ARSCH, mode: rules.mode } })}>
              {t('Back to the classic rules')}
            </button>
          </>
        ) : (
          <Locked feature="arschloch.rules" locked className="preset-locked">
            <span className="preset-locked-title">{t('What makes the Asshole, what four of a kind hand out')}</span>
          </Locked>
        )}
      </section>

      <section className="section">
        <TourSeg value={may('arschloch.tournament') ? setup.tour : 0} feature="arschloch.tournament" unit="games" onPick={(tour) => onChange({ ...setup, tour })} />
        <button type="button" className="text-btn nf-looks" onClick={() => setLooks(true)}>
          {t('Cards & table')}
        </button>
        <Collection open={looks} onClose={() => setLooks(false)} categories={['card-back', 'table']} title={t('Cards & table')} />
      </section>
    </>
  );
}
