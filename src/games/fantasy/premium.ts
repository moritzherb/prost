import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_SPELL, maxRounds, type SpellRules } from './logic';

/*
 * Spellbound's Premium options (master spec 6.21): Team mode, match settings (rounds and how many
 * cards each round), a tournament, and fantasy card and table designs. No rule sets, no Chaos or
 * No-Trump modes, no presets: all three were excluded.
 */

export { CLASSIC_SPELL, type SpellRules };

export function cleanSpell(raw: unknown, players: number): SpellRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof SpellRules, unknown>>;
  const max = maxRounds(players);
  const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : NaN);
  const rounds = int(r.rounds);
  const fixed = int(r.fixed);
  return {
    rounds: rounds >= 1 && rounds <= max ? rounds : max,
    deal: r.deal === 'falling' || r.deal === 'fixed' ? r.deal : 'rising',
    fixed: fixed >= 1 && fixed <= max ? fixed : 1,
    teams: r.teams === true && (players === 4 || players === 6),
  };
}

/** Match settings and teams each with their feature; the classic match (all rounds) without Premium. */
export function allowedSpell(raw: unknown, players: number, unlocked: (id: FeatureId) => boolean): SpellRules {
  const r = cleanSpell(raw, players);
  const match = unlocked('spellbound.match');
  return { rounds: match ? r.rounds : maxRounds(players), deal: match ? r.deal : 'rising', fixed: match ? r.fixed : 1, teams: unlocked('spellbound.teams') && r.teams };
}

export const isClassic = (r: SpellRules, players: number) => r.rounds === maxRounds(players) && r.deal === 'rising' && !r.teams;
