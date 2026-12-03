import { t, tx } from '../../i18n';
import { rankLabel } from '../../lib/cards';
import { LooksButton, ModeSeg, RulesBlock, setupCleaner, TourSeg, useMay, type Setup } from '../../premium/RulesBits';
import { SLAPS, type Combo } from './logic';
import { CLASSIC_ERS, cleanErs, MAX_COMBOS, type ErsRules } from './premium';

export type ErsSetup = Setup<ErsRules>;
export const cleanSetup = setupCleaner(cleanErs);
const SPEC = { game: 'rat-screw', kind: 'rules', data: (raw: unknown) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? cleanErs(raw) : null) };
/** English; render with t(). */
export const SLAP_NAME = { joker: tx('Joker'), double: tx('Double'), sandwich: tx('Sandwich'), tens: tx('Tens'), run: tx('Four in a row'), marriage: tx('Marriage') };
const VALUES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

/** A combination of your own, in words: "7 on top" or "2 and A on top of each other". */
export const comboText = (c: Combo) => (c.kind === 'value' ? t('{rank} on top', { rank: rankLabel(c.v) }) : t('{a} and {b} on top of each other', { a: rankLabel(c.a), b: rankLabel(c.b) }));

function ValuePick({ label, value, onPick }: { label: string; value: number; onPick: (v: number) => void }) {
  return (
    <div className="nf-opt wrap" role="radiogroup" aria-label={label}>
      <span className="nf-opt-label">{label}</span>
      {VALUES.map((v) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={`nf-pill sm${value === v ? ' on' : ''}`} onClick={() => onPick(v)}>
          {rankLabel(v)}
        </button>
      ))}
    </div>
  );
}

/** Egyptian Rat Screw's rules before a game: mode, slap rules and combinations of your own, presets, tournament, looks. */
export default function RulesPanel({ setup, onChange }: { setup: ErsSetup; onChange: (s: ErsSetup) => void }) {
  const may = useMay();
  const r = setup.rules;
  const set = (x: Partial<ErsRules>) => onChange({ ...setup, id: undefined, rules: { ...r, ...x } });
  const setCombo = (i: number, c: Combo) => set({ custom: r.custom.map((x, j) => (j === i ? c : x)) });
  const mode = may('rat-screw.modes') ? r.mode : 'classic';
  return (
    <>
      <section className="section">
        <h3 className="section-title">{t('Mode')}</h3>
        <ModeSeg
          value={mode}
          feature="rat-screw.modes"
          modes={[
            { id: 'classic', name: t('Classic') },
            { id: 'chaos', name: t('Chaos') },
            { id: 'survival', name: t('Survival') },
          ]}
          onPick={(m) => set({ mode: m })}
        />
        <p className="nf-opt-note on">
          {mode === 'chaos' ? t('A 7 turns the direction round.') : mode === 'survival' ? t('A wrong slap costs one of 3 lives instead of cards. Out of lives, your cards go under the pile.') : t('The classic rules.')}
        </p>
      </section>

      <RulesBlock title={t('Slap rules')} feature="rat-screw.rules" locked={t('Slap rules on and off, combinations of your own')} spec={SPEC} picked={setup.id} current={r} tour={setup.tour} onPick={(rules, id, tour) => onChange({ ...setup, rules, id, tour: tour ?? setup.tour })}>
        <div className="panel settings-list">
          {SLAPS.map((k) => (
            <button key={k} type="button" role="switch" aria-checked={r.slaps[k]} className={`setting-row${r.slaps[k] ? ' on' : ''}`} onClick={() => set({ slaps: { ...r.slaps, [k]: !r.slaps[k] } })}>
              <span className="setting-text">
                <span className="setting-label">{t(SLAP_NAME[k])}</span>
              </span>
              <span className="switch">
                <span className="switch-knob" />
              </span>
            </button>
          ))}
        </div>
        <h3 className="section-title">{t('Your own combinations ({n} of {max})', { n: r.custom.length, max: MAX_COMBOS })}</h3>
        {r.custom.map((c, i) => (
          <div key={i} className="panel nf-opts no-rounds kl-own">
            <div className="nf-opt" role="radiogroup" aria-label={t('Kind')}>
              <span className="nf-opt-label">{comboText(c)}</span>
              <button type="button" role="radio" aria-checked={c.kind === 'value'} className={`nf-pill sm${c.kind === 'value' ? ' on' : ''}`} onClick={() => setCombo(i, { kind: 'value', v: c.kind === 'value' ? c.v : c.a })}>
                {t('One card')}
              </button>
              <button type="button" role="radio" aria-checked={c.kind === 'pair'} className={`nf-pill sm${c.kind === 'pair' ? ' on' : ''}`} onClick={() => setCombo(i, { kind: 'pair', a: c.kind === 'pair' ? c.a : c.v, b: c.kind === 'pair' ? c.b : c.v })}>
                {t('Two cards')}
              </button>
            </div>
            {c.kind === 'value' ? (
              <ValuePick label={t('Card')} value={c.v} onPick={(v) => setCombo(i, { kind: 'value', v })} />
            ) : (
              <>
                <ValuePick label={t('One')} value={c.a} onPick={(a) => setCombo(i, { ...c, a })} />
                <ValuePick label={t('The other')} value={c.b} onPick={(b) => setCombo(i, { ...c, b })} />
              </>
            )}
            <button type="button" className="text-btn bad" onClick={() => set({ custom: r.custom.filter((_, j) => j !== i) })}>
              {t('Delete')}
            </button>
          </div>
        ))}
        <button type="button" className="text-btn" disabled={r.custom.length >= MAX_COMBOS} onClick={() => set({ custom: [...r.custom, { kind: 'value', v: 7 }] })}>
          {t('Add a combination')}
        </button>
        <button type="button" className="text-btn" onClick={() => onChange({ ...setup, id: undefined, rules: { ...CLASSIC_ERS, mode: r.mode } })}>
          {t('Back to the classic rules')}
        </button>
      </RulesBlock>

      <section className="section">
        <TourSeg value={may('rat-screw.tournament') ? setup.tour : 0} feature="rat-screw.tournament" unit="games" onPick={(tour) => onChange({ ...setup, tour })} />
        <LooksButton />
      </section>
    </>
  );
}
