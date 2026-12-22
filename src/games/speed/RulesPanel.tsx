import Stepper from '../../components/Stepper';
import { t } from '../../i18n';
import { Locked } from '../../premium/PremiumLock';
import { LooksButton, ModeSeg, RulesBlock, useMay } from '../../premium/RulesBits';
import { CLASSIC_SPEED, cleanSpeed, HAND, PILE, SUDDEN_PILE, type SpeedRules } from './premium';

/** What the host picked for the next match: the rules and the preset they came from. */
export interface SpeedSetup {
  rules: SpeedRules;
  id?: string;
  /** Spit rules instead of Speed's (free; the Premium options don't apply to it). */
  spit?: boolean;
}
export const cleanSetup = (raw: unknown): SpeedSetup => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<SpeedSetup>;
  return { rules: cleanSpeed(r.rules), id: typeof r.id === 'string' ? r.id : undefined, ...(r.spit === true ? { spit: true } : {}) };
};
const SPEC = { game: 'speed', kind: 'match', data: (raw: unknown) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? cleanSpeed(raw) : null) };

/** How the picked match is played, in a line (before the start and in play). */
export function modeText(r: SpeedRules) {
  if (r.mode === 'sudden') return t('Sudden Death: one short game with {n} cards each.', { n: SUDDEN_PILE });
  if (r.mode === 'relay') return t('Team Relay: two teams take turns, a duel each; the first team to win {n} duels wins.', { n: Math.floor(Math.max(3, r.best) / 2) + 1 });
  return r.best > 1 ? t('Best of {n}: the first to win {k} games wins.', { n: r.best, k: Math.floor(r.best / 2) + 1 }) : t('One duel, the classic rules.');
}

/** Speed's match before the deal: mode, best of, hand limit and starting cards, presets of all of it, looks. */
export default function RulesPanel({ setup, onChange }: { setup: SpeedSetup; onChange: (s: SpeedSetup) => void }) {
  const may = useMay();
  const r = setup.rules;
  const set = (x: Partial<SpeedRules>) => onChange({ ...setup, id: undefined, rules: { ...r, ...x } });
  const modes = may('speed.modes');
  const shown = { ...r, mode: modes ? r.mode : 'classic', best: modes ? r.best : 1 } as SpeedRules;
  return (
    <>
      <section className="section">
        <h3 className="section-title">{t('Mode')}</h3>
        <ModeSeg
          value={shown.mode}
          feature="speed.modes"
          modes={[
            { id: 'classic', name: t('Duel') },
            { id: 'sudden', name: t('Sudden Death') },
            { id: 'relay', name: t('Team Relay') },
          ]}
          onPick={(mode) => set({ mode })}
        />
        {shown.mode !== 'sudden' &&
          (modes ? (
            <div className="nf-opt wrap" role="radiogroup" aria-label={t('Best of')}>
              <span className="nf-opt-label">{t('Best of')}</span>
              {([1, 3, 5] as const)
                .filter((n) => shown.mode !== 'relay' || n > 1)
                .map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={Math.max(shown.mode === 'relay' ? 3 : 1, shown.best) === n} className={`nf-pill${Math.max(shown.mode === 'relay' ? 3 : 1, shown.best) === n ? ' on' : ''}`} onClick={() => set({ best: n })}>
                    {n === 1 ? t('One game') : t('Best of {n}', { n })}
                  </button>
                ))}
            </div>
          ) : (
            <Locked feature="speed.modes" locked className="preset-locked">
              <span className="preset-locked-title">{t('Best of 3 or 5')}</span>
            </Locked>
          ))}
        <p className="nf-opt-note on">{modeText(shown)}</p>
      </section>

      <RulesBlock title={t('Rules')} feature="speed.rules" locked={t('Hand limit and starting cards, saved as matches')} spec={SPEC} picked={setup.id} current={r} onPick={(rules, id) => onChange({ ...setup, rules, id })}>
        <div className="panel nf-opts">
          <Stepper label={t('Hand limit')} value={r.hand} min={HAND.min} max={HAND.max} name={String} onChange={(hand) => set({ hand })} />
          {shown.mode !== 'sudden' && <Stepper label={t('Cards each')} value={r.pile} min={PILE.min} max={PILE.max} name={String} onChange={(pile) => set({ pile })} />}
        </div>
        {shown.mode === 'sudden' && <p className="nf-opt-note on">{t('Sudden Death always deals {n} cards each.', { n: SUDDEN_PILE })}</p>}
        <button type="button" className="text-btn" onClick={() => set({ hand: CLASSIC_SPEED.hand, pile: CLASSIC_SPEED.pile })}>
          {t('Back to the classic rules')}
        </button>
      </RulesBlock>

      <section className="section">
        <LooksButton />
      </section>
    </>
  );
}
