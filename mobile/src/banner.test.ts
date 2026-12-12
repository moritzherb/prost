import { describe, expect, it } from 'vitest';
import { bannerShown, isHomeRoute } from './banner';

const menu = { ready: true, on: true, playing: false, route: '/hub' as string | null, noAds: false };

describe('banner under the page', () => {
  it('is not shown on the home screen', () => {
    expect(isHomeRoute('/')).toBe(true);
    expect(isHomeRoute('')).toBe(true);
    expect(isHomeRoute('/?x=1')).toBe(true);
    expect(bannerShown({ ...menu, route: '/' })).toBe(false);
  });
  it('is not shown before the page has said which screen it shows', () => {
    expect(bannerShown({ ...menu, route: null })).toBe(false);
  });
  it('stays on the other menus', () => {
    for (const r of ['/hub', '/hub/social', '/games/horse-race', '/settings']) expect(isHomeRoute(r)).toBe(false);
    expect(bannerShown(menu)).toBe(true);
  });
  it('stays off in a game, with Premium / No Ads, before ads are ready or when switched off', () => {
    expect(bannerShown({ ...menu, playing: true })).toBe(false);
    expect(bannerShown({ ...menu, noAds: true })).toBe(false);
    expect(bannerShown({ ...menu, ready: false })).toBe(false);
    expect(bannerShown({ ...menu, on: false })).toBe(false);
  });
});
