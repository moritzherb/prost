import { useState } from 'react';
import Stepper from '../../components/Stepper';
import { getLang, t } from '../../i18n';
import { load, save } from '../../lib/storage';
import { unlocked, type FeatureId } from '../../premium/catalog';
import Collection from '../../premium/Collection';
import PresetShelf from '../../premium/PresetShelf';
import { Locked } from '../../premium/PremiumLock';
import { listPresets, savePreset } from '../../premium/presets';
import { useEntitlements } from '../../premium/store';
import type { Rules } from './logic';
import { allowedRules, cleanRules, DEFAULT_RULES, LIMITS, TEAM_TARGET, teamCounts } from './premium';

const RULES_SPEC = { game: 'five-thousand', kind: 'rules', data: (raw: unknown) => (raw && typeof raw === 'object' ? cleanRules(raw) : null) };
export const fmt = (n: number) => n.toLocaleString(getLang() === 'de' ? 'de-DE' : 'en-US');

/**
 * 5000's Premium setup, the same on one phone and in a room: the rules played to (with rule sets),
 * team mode, and the dice and table looks. Kept for next time; Premium is checked again at the deal.
 */
export function useFkSetup(players: { name: string }[]) {
  const [rules, setRules] = useState<Rules>(() => cleanRules(load<unknown>('five-thousand-rules', DEFAULT_RULES)));
  const [teams, setTeams] = useState(() => load<number>('five-thousand-teams', 0));
  const [ruleSet, setRuleSet] = useState<string | undefined>();
  const [looks, setLooks] = useState(false);
  const owned = useEntitlements();
  const may = (id: FeatureId) => unlocked(id, owned);
  // Equal teams only: the counts this crew splits into evenly.
  const counts = teamCounts(players.length);
  const teamCount = may('five-thousand.teams') && counts.includes(teams) ? teams : 0;
  const [, bump] = useState(0);
  const changeRules = (r: Rules) => {
    setRules(r);
    save('five-thousand-rules', r);
  };
  // The picked rule set, if the numbers now differ from it: they can be saved into it.
  const pickedSet = ruleSet ? listPresets('five-thousand', 'rules').find((p) => p.id === ruleSet) : undefined;
  const changed = !!pickedSet && JSON.stringify(cleanRules(pickedSet.data)) !== JSON.stringify(rules);
  /** What the game will be played to, Premium checked. */
  const target = teamCount ? TEAM_TARGET : allowedRules(rules, may).target;
  /** Anything but the classic game picked (and allowed). */
  const custom = teamCount > 0 || JSON.stringify(allowedRules(rules, may)) !== JSON.stringify(DEFAULT_RULES);

  const view = (
    <>
        <button type="button" className="text-btn nf-looks" onClick={() => setLooks(true)}>
          {t('Dice & table')}
        </button>
        <Collection open={looks} onClose={() => setLooks(false)} categories={['dice', 'table']} title={t('Dice & table')} />

        <section className="section">
          <h3 className="section-title">{t('Rules')}</h3>
          {may('five-thousand.rules') ? (
            <>
              <div className="panel nf-opts no-rounds">
                <Stepper label={t('Target')} value={teamCount ? TEAM_TARGET : rules.target} min={LIMITS.target.min} max={teamCount ? TEAM_TARGET : LIMITS.target.max} step={LIMITS.target.step} name={fmt} onChange={(target) => !teamCount && changeRules({ ...rules, target })} />
                <Stepper label={t('To get in')} value={rules.entry} min={LIMITS.entry.min} max={LIMITS.entry.max} step={LIMITS.entry.step} name={fmt} onChange={(entry) => changeRules({ ...rules, entry })} />
                <Stepper label={t('Penalty')} value={rules.penalty} min={LIMITS.penalty.min} max={LIMITS.penalty.max} step={LIMITS.penalty.step} name={fmt} onChange={(penalty) => changeRules({ ...rules, penalty })} />
                {teamCount > 0 && <p className="nf-opt-note on">{t('Teams always play to 5,000.')}</p>}
              </div>
              {changed && pickedSet && (
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => {
                    savePreset({ ...pickedSet, data: rules });
                    bump((n) => n + 1);
                  }}
                >
                  {t('Save changes to “{name}”', { name: pickedSet.name })}
                </button>
              )}
              <h3 className="section-title">{t('Your rule sets')}</h3>
              <PresetShelf
                feature="five-thousand.rules"
                spec={RULES_SPEC}
                picked={ruleSet}
                title={t('Rule sets')}
                onPick={(p) => {
                  changeRules(p.data);
                  setRuleSet(p.id);
                }}
                onEdit={(p) => {
                  // A rule set is edited right here: pick it, change the numbers, save it again.
                  if (p) {
                    changeRules(p.data);
                    setRuleSet(p.id);
                  } else {
                    const id = `rules-${Date.now().toString(36)}`;
                    if (savePreset({ v: 1, id, game: 'five-thousand', kind: 'rules', name: t('{target} · in at {entry}', { target: fmt(rules.target), entry: fmt(rules.entry) }), data: rules, updatedAt: Date.now() })) setRuleSet(id);
                  }
                  bump((n) => n + 1);
                }}
              />
            </>
          ) : (
            <Locked feature="five-thousand.rules" locked className="preset-locked">
              <span className="preset-locked-title">{t('Target, entry and penalty')}</span>
            </Locked>
          )}
        </section>

        <section className="section">
          <h3 className="section-title">{t('Teams')}</h3>
          {may('five-thousand.teams') ? (
            counts.length ? (
              <div className="panel nf-opts no-rounds">
                <div className="nf-opt pt-setting" role="radiogroup" aria-label={t('Teams')}>
                  {[0, ...counts].map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={teamCount === n} className={`nf-pill${teamCount === n ? ' on' : ''}`} onClick={() => (setTeams(n), save('five-thousand-teams', n))}>
                      {n ? t('{n} teams', { n }) : t('Off')}
                    </button>
                  ))}
                </div>
                {teamCount > 0 && (
                  <p className="nf-opt-note on">
                    {Array.from({ length: teamCount }, (_, k) => players.filter((_, i) => i % teamCount === k).map((p) => p.name).join(' & ')).join(' · ')}
                  </p>
                )}
              </div>
            ) : (
              <p className="nf-opt-note on">{t('Team mode needs equal teams of two or more: 4, 6, 8 … players.')}</p>
            )
          ) : (
            <Locked feature="five-thousand.teams" locked className="preset-locked">
              <span className="preset-locked-title">{t('Team mode')}</span>
            </Locked>
          )}
        </section>
    </>
  );
  return { view, rules, teams: teamCount, target, custom };
}
