import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { FEATURES, gated, unlocked, type FeatureId } from './catalog';
import { isEntitlement } from './entitlements';
import { closePaywall, getPaywall } from './paywallStore';

afterEach(closePaywall);

describe('feature catalog', () => {
  it('describes every feature with a valid entitlement and copy', () => {
    for (const [id, f] of Object.entries(FEATURES)) {
      expect(isEntitlement(f.requires), id).toBe(true);
      expect(f.name.length, id).toBeGreaterThan(0);
      expect(f.description.length, id).toBeGreaterThan(0);
    }
  });

  // The approved Free/Premium split. A gate is added or removed only with the owner's approval: change this list in the same commit.
  it('keeps exactly the approved Premium gates', () => {
    expect(Object.keys(FEATURES).sort()).toEqual([
    'accordion.challenges', 'accordion.daily', 'accordion.difficulty', 'accordion.rules', 'accordion.undo',
    'arschloch.modes', 'arschloch.rules', 'beat-the-deck.challenges', 'beat-the-deck.daily',
    'beat-the-deck.difficulty', 'beat-the-deck.modes', 'beat-the-deck.stats', 'bus-driver.custom-ride',
    'bus-driver.length', 'bus-driver.roads', 'color-clash.deck', 'color-clash.jump-in', 'color-clash.modes',
    'cosmetics.box', 'cosmetics.card-backs', 'cosmetics.dice', 'cosmetics.fantasy', 'cosmetics.party-world',
    'cosmetics.quiz', 'cosmetics.race', 'cosmetics.reveal', 'cosmetics.table', 'cosmetics.talk-card',
    'cosmetics.throw', 'cosmetics.ttt', 'cosmetics.wheel', 'five-thousand.rules', 'five-thousand.teams',
    'friends.boards', 'fuck-the-dealer.modes', 'fuck-the-dealer.rules', 'game-nights.planner', 'horse-race.betting',
    'horse-race.modes', 'horse-race.settings', 'hose-runter.stats', 'kings-cup.deck', 'kings-cup.rules', 'klatschen.deck',
    'maexchen.house-rules', 'maexchen.scoring', 'mega-ttt.board', 'mega-ttt.challenges', 'mega-ttt.modes',
    'number-flip.advanced', 'number-flip.challenges', 'number-flip.daily', 'number-flip.survival',
    'number-flip.teams', 'number-flip.time-attack', 'palace.modes', 'palace.rules', 'party.board-packs',
    'party.boards', 'party.pawns', 'party.settings', 'party.share', 'president.modes', 'president.rules',
    'princess-treatment.filters', 'princess-treatment.packs', 'profile.long-term-stats',
    'pub-quiz.all', 'pub-quiz.modes', 'pub-quiz.packs', 'pub-quiz.settings', 'rat-screw.modes', 'rat-screw.rules',
    'schweinerei.challenges', 'schweinerei.risk', 'season.premium-track', 'speed.modes', 'speed.rules',
    'spellbound.match', 'spellbound.teams', 'spin-bottle.prompts', 'ten-but.filters', 'ten-but.packs', 'trash.modes',
    'trash.rules', 'trash.setup', 'vierer.flow', 'vierer.scoring', 'vierer.sets', 'vierer.teams',
    'who-drinks.filters', 'who-drinks.packs', 'who-drinks.presets', 'who-drinks.scoring',
    ]);
    for (const f of Object.values(FEATURES)) expect(f.requires).toBe('premium');
  });

  it('locks Premium features for free users', () => {
    expect(unlocked('number-flip.survival', new Set())).toBe(false);
    expect(unlocked('number-flip.survival', new Set(['premium']))).toBe(true);
    expect(unlocked('number-flip.survival', new Set(['no_ads']))).toBe(false);
  });
});

describe('gated', () => {
  const id: FeatureId = 'number-flip.daily';

  it('opens the paywall for this feature instead of acting when locked', () => {
    let ran = false;
    gated(id, () => (ran = true), new Set())();
    expect(ran).toBe(false);
    expect(getPaywall()).toEqual({ open: true, feature: id });
  });

  it('acts when unlocked', () => {
    let ran = 0;
    gated(id, (n: number) => (ran = n), new Set(['premium']))(4);
    expect(ran).toBe(4);
    expect(getPaywall().open).toBe(false);
  });
});

describe('the Game Night Planner', () => {
  it('promises a day, a duration and copies only while its editor has them', () => {
    const editor = readFileSync('src/hub/GameNightsView.tsx', 'utf8');
    const promise = `${FEATURES['game-nights.planner'].description} ${/hint=\{t\('(Several games[^']+)'/.exec(editor)?.[1]}`;
    if (!editor.includes('set({ date')) expect(promise).not.toMatch(/\bday\b|\btime\b/);
    if (!editor.includes('set({ minutes')) expect(promise).not.toMatch(/how long/);
    if (!editor.includes('duplicate(')) expect(promise).not.toMatch(/copy/);
  });
});
