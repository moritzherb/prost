import { useState } from 'react';
import { t, tx } from '../../i18n';
import Collection from '../../premium/Collection';
import { Locked } from '../../premium/PremiumLock';
import PresetShelf from '../../premium/PresetShelf';
import { savePreset } from '../../premium/presets';
import { joinTour, splitTour, withTour } from '../../premium/tournament';
import { ModeSeg, TourSeg, useMay } from '../../premium/RulesBits';
import { SPECIALS, type Effect } from './logic';
import { CLASSIC_PALACE, cleanPalace, EFFECTS, type PalaceRules } from './premium';

export interface PalaceSetup {
  rules: PalaceRules;
  id?: string;
  /** Tournament games (0: a single game). */
  tour: number;
}

export const cleanSetup = (raw: unknown): PalaceSetup => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<PalaceSetup>;
  return { rules: cleanPalace(r.rules), id: typeof r.id === 'string' ? r.id : undefined, tour: [3, 5, 7].includes(r.tour as number) ? (r.tour as number) : 0 };
};

const SPEC = { game: 'palace', kind: 'rules', data: (raw: unknown) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? cleanPalace(raw) : null) };
/** English; render with t(). */
export const EFFECT_NAME: Record<Effect, string> = { reset: tx('Start again'), copy: tx('Copy'), lower: tx('Lower'), burn: tx('Clear'), none: tx('Nothing') };

const MODE_NAME = { classic: tx('Classic'), chaos: tx('Chaos'), hardcore: tx('Hardcore') };

/** The rules in one line, for everyone at the table: "Chaos · 2: Start again · 3: Copy · …". */
export const rulesText = (r: PalaceRules) => [t(MODE_NAME[r.mode]), ...SPECIALS.map((v) => `${v}: ${t(EFFECT_NAME[r.effects[v]])}`)].join(' · ');

/** The host's Palace rules: mode, what the special cards do, presets, tournament and looks. */
export default function RulesPanel({ setup, onChange }: { setup: PalaceSetup; onChange: (s: PalaceSetup) => void }) {
  const may = useMay();
  const pick = (data: Parameters<typeof splitTour>[0], id: string) => {
    const x = splitTour(data);
    onChange({ ...setup, rules: x.rules as typeof setup.rules, id, tour: x.tour ?? setup.tour });
  };
  const [looks, setLooks] = useState(false);
  const rules = setup.rules;
  const set = (r: Partial<PalaceRules>) => onChange({ ...setup, id: undefined, rules: { ...rules, ...r } });
  const mode = may('palace.modes') ? rules.mode : 'classic';
  return (
    <>
      <section className="section">
        <h3 className="section-title">{t('Mode')}</h3>
        <ModeSeg
          value={mode}
          feature="palace.modes"
          modes={[
            { id: 'classic', name: t('Classic') },
            { id: 'chaos', name: t('Chaos') },
            { id: 'hardcore', name: t('Hardcore') },
          ]}
          onPick={(m) => set({ mode: m })}
        />
        <p className="nf-opt-note on">
          {mode === 'chaos'
            ? t('An 8 skips the next player, a Jack turns the direction round.')
            : mode === 'hardcore'
              ? t('No risking it from the stock, and four of a kind are only cards: they don’t clear the pile.')
              : t('The classic rules.')}
        </p>
      </section>

      <section className="section">
        <h3 className="section-title">{t('Special cards')}</h3>
        {may('palace.rules') ? (
          <>
            <div className="panel nf-opts no-rounds">
              {SPECIALS.map((v) => (
                <div key={v} className="nf-opt wrap" role="radiogroup" aria-label={t('What the {rank} does', { rank: String(v) })}>
                  <span className="nf-opt-label">{v}</span>
                  {EFFECTS.map((e) => (
                    <button key={e} type="button" role="radio" aria-checked={rules.effects[v] === e} className={`nf-pill sm${rules.effects[v] === e ? ' on' : ''}`} onClick={() => set({ effects: { ...rules.effects, [v]: e } })}>
                      {t(EFFECT_NAME[e])}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <p className="nf-opt-note on">{t('Start again, Copy and Clear go on anything. Lower: the next card must be that value or lower. Nothing: a plain card.')}</p>
            <PresetShelf
              feature="palace.rules"
              spec={withTour(SPEC)}
              picked={setup.id}
              title={t('Rule sets')}
              onPick={(p) => pick(p.data, p.id)}
              onEdit={(p) => {
                if (p) return pick(p.data, p.id);
                const id = `rules-${Date.now().toString(36)}`;
                if (savePreset({ v: 1, id, game: 'palace', kind: 'rules', name: t('Our rules'), data: joinTour(rules, setup.tour), updatedAt: Date.now() })) onChange({ ...setup, id });
              }}
            />
            <button type="button" className="text-btn" onClick={() => onChange({ ...setup, id: undefined, rules: { ...CLASSIC_PALACE, mode: rules.mode } })}>
              {t('Back to the classic rules')}
            </button>
          </>
        ) : (
          <Locked feature="palace.rules" locked className="preset-locked">
            <span className="preset-locked-title">{t('What the 2, 3, 7 and 10 do')}</span>
          </Locked>
        )}
      </section>

      <section className="section">
        <TourSeg value={may('palace.tournament') ? setup.tour : 0} feature="palace.tournament" unit="games" onPick={(tour) => onChange({ ...setup, tour })} />
        <button type="button" className="text-btn nf-looks" onClick={() => setLooks(true)}>
          {t('Cards & table')}
        </button>
        <Collection open={looks} onClose={() => setLooks(false)} categories={['card-back', 'table']} title={t('Cards & table')} />
      </section>
    </>
  );
}
