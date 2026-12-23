import Stepper from '../../components/Stepper';
import { t } from '../../i18n';
import { Locked } from '../../premium/PremiumLock';
import { LooksButton, ModeSeg, RulesBlock, useMay } from '../../premium/RulesBits';
import { ROW_OPTIONS } from './logic';
import { allowedRace, CLASSIC_RACE, cleanRace, FREE_MAX_ROWS, ROWS, type RaceRules } from './premium';

/** The race the group picked: the settings and the preset they came from. */
export interface RaceSetup {
  rules: RaceRules;
  id?: string;
}
export const cleanSetup = (raw: unknown): RaceSetup => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<RaceSetup>;
  return { rules: cleanRace(r.rules), id: typeof r.id === 'string' ? r.id : undefined };
};
const SPEC = { game: 'horse-race', kind: 'race', data: (raw: unknown) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? cleanRace(raw) : null) };

/** What the picked mode does, in a line. */
export function modeText(r: RaceRules) {
  if (r.mode === 'championship') return t('Championship: {n} races for points; everyone bets again before each one, the best total wins.', { n: r.races });
  if (r.mode === 'mystery') return t('Mystery Race: a side card can hide a surprise. It moves its Ace two rows up, sends it back one, or stops it. Nobody drinks more for it.');
  return t('The classic race.');
}

/** Horse Race before the bets: track, side cards, mode, betting, presets of all of it, looks. */
export default function RulesPanel({ setup, onChange }: { setup: RaceSetup; onChange: (s: RaceSetup) => void }) {
  const may = useMay();
  const r = setup.rules;
  // What will be played (Premium checked): the controls show that.
  const shown = allowedRace(r, may);
  const set = (x: Partial<RaceRules>) => onChange({ id: undefined, rules: cleanRace({ ...r, ...x }) });
  return (
    <>
      {/* Free: the four lengths that were always there. Premium: 3 to 12 rows and fewer side cards (below). */}
      {!may('horse-race.settings') && (
        <section className="section" data-fold-sum={t('{n} rows', { n: shown.rows })}>
          <h3 className="section-title">{t('Track length')}</h3>
          <div className="seg">
            {ROW_OPTIONS.map((n) => (
              <button key={n} type="button" className={`seg-btn${shown.rows === n ? ' active' : ''}`} aria-pressed={shown.rows === n} onClick={() => set({ rows: n, sides: n })}>
                <span className="seg-main">{n}</span>
                <span className="seg-sub">{t('rows')}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <RulesBlock title={t('Race settings')} feature="horse-race.settings" locked={t('3 to 12 rows, fewer side cards, saved races')} spec={SPEC} picked={setup.id} current={r} onPick={(rules, id) => onChange({ rules, id })}>
        <div className="panel nf-opts">
          <Stepper label={t('Rows')} value={r.rows} min={ROWS.min} max={ROWS.max} name={String} onChange={(rows) => set({ rows, sides: r.sides === r.rows ? rows : Math.min(r.sides, rows) })} />
          <Stepper label={t('Side cards')} value={r.sides} min={0} max={r.rows} name={(n) => (n ? String(n) : t('None'))} onChange={(sides) => set({ sides })} />
        </div>
        <p className="nf-opt-note on">{r.sides === r.rows ? t('A side card next to every row.') : t('The side cards are spread over the track; the other rows have none.')}</p>
      </RulesBlock>

      <section className="section">
        <h3 className="section-title">{t('Mode')}</h3>
        <ModeSeg
          value={shown.mode}
          feature="horse-race.modes"
          // One per row: the full names do not fit three abreast on a phone.
          stack
          modes={[
            { id: 'classic', name: t('Classic') },
            { id: 'championship', name: t('Championship') },
            { id: 'mystery', name: t('Mystery Race') },
          ]}
          onPick={(mode) => set({ mode })}
        />
        {shown.mode === 'championship' && (
          <div className="nf-opt wrap" role="radiogroup" aria-label={t('Races')}>
            <span className="nf-opt-label">{t('Races')}</span>
            {([3, 5] as const).map((n) => (
              <button key={n} type="button" role="radio" aria-checked={r.races === n} className={`nf-pill${r.races === n ? ' on' : ''}`} onClick={() => set({ races: n })}>
                {String(n)}
              </button>
            ))}
          </div>
        )}
        <p className="nf-opt-note on">{modeText(shown)}</p>
      </section>

      <section className="section">
        <h3 className="section-title">{t('Betting')}</h3>
        {may('horse-race.betting') ? (
          <>
            <div className="seg" role="radiogroup" aria-label={t('Betting')}>
              {(['sips', 'points'] as const).map((b) => (
                <button key={b} type="button" role="radio" aria-checked={shown.betting === b} disabled={shown.mode === 'championship' || shown.rows > FREE_MAX_ROWS} className={`seg-btn${shown.betting === b ? ' active' : ''}`} onClick={() => set({ betting: b })}>
                  <span className="seg-main">{b === 'sips' ? t('Sips') : t('Points')}</span>
                </button>
              ))}
            </div>
            <div className="panel nf-opts">
              <Stepper label={t('Highest stake')} value={r.maxStake} min={1} max={CLASSIC_RACE.maxStake} name={String} onChange={(maxStake) => set({ maxStake })} />
            </div>
            <p className="nf-opt-note on">{shown.mode === 'championship' ? t('A Championship is always played for points, nobody drinks.') : shown.rows > FREE_MAX_ROWS ? t('A track of more than {n} rows is played for points, nobody drinks.', { n: FREE_MAX_ROWS }) : shown.betting === 'points' ? t('Points instead of sips: nobody drinks.') : t('Never more than {n} sips on a horse.', { n: r.maxStake })}</p>
          </>
        ) : (
          <Locked feature="horse-race.betting" locked className="preset-locked">
            <span className="preset-locked-title">{t('Points instead of sips, a highest stake')}</span>
          </Locked>
        )}
      </section>

      <section className="section">
        <LooksButton categories={['race-figure', 'race-track', 'race-show']} title={t('Race looks')} />
      </section>
    </>
  );
}
