import Stepper from '../../components/Stepper';
import { t, tx } from '../../i18n';
import { Locked } from '../../premium/PremiumLock';
import { LooksButton, ModeSeg, RulesBlock, setupCleaner, TourSeg, useMay, type Setup } from '../../premium/RulesBits';
import { POINTS, type FlowKind } from './logic';
import { CLASSIC_VIERER, cleanVierer, FLOW_MAX, type ViererRules } from './premium';

export type ViererSetup = Setup<ViererRules>;
export const cleanSetup = setupCleaner(cleanVierer);
const SPEC = { game: 'vierer', kind: 'rules', data: (raw: unknown) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? cleanVierer(raw) : null) };
/** English; render with t(). */
export const KIND_NAME: Record<FlowKind, string> = { queens: tx('Queens'), king: tx('King of clubs'), tricks: tx('Tricks'), jacks: tx('Jacks round') };
/** What each rule set changes, before the game (English; render with t()). */
export const SET_TEXT = {
  classic: tx('The classic rules: a round ends early once its Queens or the King of clubs are taken.'),
  hardcore: tx('Hardcore: all 13 tricks are always played, and whoever takes the last trick of a round gets 20 more points.'),
  strategic: tx('Strategic: in the Jacks round, every time you have to pass you get 5 points.'),
};
const KINDS: FlowKind[] = ['queens', 'king', 'tricks', 'jacks'];

/** 4er's rules before a game: rule set, points, round sequence, teams, presets of all of it, tournament, looks. */
export default function RulesPanel({ setup, onChange }: { setup: ViererSetup; onChange: (s: ViererSetup) => void }) {
  const may = useMay();
  const r = setup.rules;
  const set = (x: Partial<ViererRules>) => onChange({ ...setup, id: undefined, rules: { ...r, ...x } });
  const p = r.points;
  return (
    <>
      <section className="section">
        <h3 className="section-title">{t('Rule set')}</h3>
        <ModeSeg
          value={may('vierer.sets') ? r.set : 'classic'}
          feature="vierer.sets"
          modes={[
            { id: 'classic', name: t('Classic') },
            { id: 'hardcore', name: t('Hardcore') },
            { id: 'strategic', name: t('Strategic') },
          ]}
          onPick={(x) => set({ set: x })}
        />
        <p className="nf-opt-note on">{t(SET_TEXT[may('vierer.sets') ? r.set : 'classic'])}</p>
      </section>

      <RulesBlock title={t('Points')} feature="vierer.scoring" locked={t('What Queens, the King, tricks and the Jacks round are worth')} spec={SPEC} picked={setup.id} current={r} tour={setup.tour} onPick={(rules, id, tour) => onChange({ ...setup, rules, id, tour: tour ?? setup.tour })}>
        <div className="panel nf-opts no-rounds">
          <Stepper label={t('Each Queen')} value={p.queen} min={0} max={50} step={5} name={String} onChange={(queen) => set({ points: { ...p, queen } })} />
          <Stepper label={t('King of clubs')} value={p.king} min={0} max={100} step={10} name={String} onChange={(king) => set({ points: { ...p, king } })} />
          <Stepper label={t('Each trick')} value={p.trick} min={0} max={20} name={String} onChange={(trick) => set({ points: { ...p, trick } })} />
          <Stepper label={t('Jacks round: first out')} value={p.first} min={-100} max={0} step={10} name={String} onChange={(first) => set({ points: { ...p, first } })} />
          <Stepper label={t('Jacks round: second out')} value={p.second} min={-100} max={0} step={10} name={String} onChange={(second) => set({ points: { ...p, second } })} />
        </div>
        <button type="button" className="text-btn" onClick={() => set({ points: POINTS })}>
          {t('Back to the classic points')}
        </button>
      </RulesBlock>

      <section className="section">
        <h3 className="section-title">{t('Round sequence')}</h3>
        {may('vierer.flow') ? (
          <>
            {r.flow.length ? (
              <ol className="acc-history">
                {r.flow.map((k, i) => (
                  <li key={i}>
                    {t(KIND_NAME[k])}{' '}
                    <button type="button" className="text-btn" disabled={i === 0} aria-label={t('Earlier')} onClick={() => set({ flow: r.flow.map((x, j) => (j === i - 1 ? k : j === i ? r.flow[i - 1] : x)) })}>
                      ↑
                    </button>
                    <button type="button" className="text-btn bad" aria-label={t('Delete')} onClick={() => set({ flow: r.flow.filter((_, j) => j !== i) })}>
                      ✕
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="nf-opt-note on">{t('Classic: the three trick rounds in the order the callers pick, then the Jacks round.')}</p>
            )}
            <div className="nf-opt wrap" role="group" aria-label={t('Add a round')}>
              <span className="nf-opt-label">{t('Add')}</span>
              {KINDS.map((k) => (
                <button key={k} type="button" className="nf-pill sm" disabled={r.flow.length >= FLOW_MAX} onClick={() => set({ flow: [...r.flow, k] })}>
                  {t(KIND_NAME[k])}
                </button>
              ))}
            </div>
            {r.flow.length > 0 && (
              <button type="button" className="text-btn" onClick={() => set({ flow: [] })}>
                {t('Back to the classic rounds')}
              </button>
            )}
          </>
        ) : (
          <Locked feature="vierer.flow" locked className="preset-locked">
            <span className="preset-locked-title">{t('Which rounds, in which order, how often')}</span>
          </Locked>
        )}
      </section>

      <section className="section">
        <h3 className="section-title">{t('2 v 2 teams')}</h3>
        {may('vierer.teams') ? (
          <div className="settings-list">
            <button type="button" role="switch" aria-checked={r.teams} className={`setting-row${r.teams ? ' on' : ''}`} onClick={() => set({ teams: !r.teams })}>
              <span className="setting-text">
                <span className="setting-label">{t('Two teams')}</span>
                <span className="setting-hint">{t('Partners sit across; the lower team total wins.')}</span>
              </span>
              <span className="switch">
                <span className="switch-knob" />
              </span>
            </button>
          </div>
        ) : (
          <Locked feature="vierer.teams" locked className="preset-locked">
            <span className="preset-locked-title">{t('Two teams')}</span>
          </Locked>
        )}
      </section>

      <section className="section">
        <TourSeg value={may('vierer.tournament') ? setup.tour : 0} feature="vierer.tournament" unit="games" onPick={(tour) => onChange({ ...setup, tour })} />
        {JSON.stringify(r) !== JSON.stringify(CLASSIC_VIERER) && (
          <button type="button" className="text-btn" onClick={() => onChange({ ...setup, id: undefined, rules: CLASSIC_VIERER })}>
            {t('Back to the classic rules')}
          </button>
        )}
        <LooksButton />
      </section>
    </>
  );
}
