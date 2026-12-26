import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FEATURES } from '../premium/catalog';
import { HUB_AREAS, isHubArea } from './areas';
import GameNights from './GameNightsView';
import Hub from './Hub';
import { premiumByGame } from './Shop';

describe('the Hub', () => {
  it('has the five approved areas, each an address of its own', () => {
    expect(HUB_AREAS.map((a) => a.id)).toEqual(['game-nights', 'profile', 'friends', 'store', 'collection']);
    expect(isHubArea('friends')).toBe(true);
    expect(isHubArea('admin')).toBe(false);
    expect(isHubArea(undefined)).toBe(false);
  });

  it('shows the five areas, and itself for an unknown one', () => {
    for (const area of [undefined, 'nope']) {
      const out = renderToStaticMarkup(<Hub area={area} />);
      for (const a of ['Store', 'My Profile', 'Friends', 'Game Nights', 'Collection &amp; Studio']) expect(out).toContain(a);
      expect(out).not.toContain('Discover');
    }
  });

  it('lists every game with Premium features once, with all of them', () => {
    const listed = premiumByGame();
    expect(new Set(listed.map((x) => x.game.id)).size).toBe(listed.length);
    const ids = listed.flatMap((x) => x.features);
    expect(ids.every((id) => FEATURES[id].area === listed.find((x) => x.features.includes(id))!.game.id)).toBe(true);
    expect(ids).not.toContain('game-nights.planner');
  });

  it('keeps playing together free and shows the planner locked to a free user', () => {
    const out = renderToStaticMarkup(<GameNights />);
    expect(out).toContain('Play together');
    // The planner is the only locked row.
    expect(out.match(/premium-locked/g)).toHaveLength(1);
    expect(out).toMatch(/premium-locked[^>]*aria-label="Game Night Planner\. Premium feature, locked/);
    expect(out).not.toContain('New game night');
  });
});
