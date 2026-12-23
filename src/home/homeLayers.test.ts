import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pitchFor } from './useRows';

const global = readFileSync('src/styles/global.css', 'utf8');
const pop = readFileSync('src/styles/pop.css', 'utf8');
/** The declarations of the first rule written exactly as `selector {`. */
const rule = (css: string, selector: string) => {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf('}', at));
};

describe('blurred screens', () => {
  it('blurs under the Hub together with the dim, in the same time (one before the other flickered)', () => {
    const blur = rule(global, '.hub-blur');
    expect(blur).toMatch(/backdrop-filter: blur/);
    expect(blur).toMatch(/animation: hub-blur-in 0\.28s ease-out backwards/);
    const scrim = rule(global, '.hub-scrim');
    expect(scrim).not.toMatch(/backdrop-filter/);
    expect(scrim).toMatch(/animation: hub-scrim-in 0\.28s ease-out backwards/);
  });

  it('opens the search with its blur at once', () => {
    expect(rule(pop, '.os-search')).toMatch(/backdrop-filter: blur\(18px\)/);
    expect(pop).toMatch(/\.os-search \{[^}]*animation: none;/);
  });

  it('pulls down the same veil the search has, so nothing darkens as it opens', () => {
    const dim = rule(pop, '.sb-pull-dim');
    expect(dim).toMatch(/backdrop-filter: blur\(18px\)/);
    const searchBg = /html\[data-look='pop'\] \.os-search \{\s*background: ([^;]+);/.exec(pop)?.[1];
    expect(searchBg).toBeTruthy();
    expect(dim).toContain(`background: ${searchBg};`);
  });
});

describe('the App Library', () => {
  it('scrolls its folders under the bar, which stays, and they don’t bounce when pulled down (the pull opens its search)', () => {
    expect(pop).toMatch(/\.os-home\.ios \.sb-lib-scroll \{[^}]*overscroll-behavior-y: none;/);
    expect(rule(pop, '.sb-lib-scroll')).toMatch(/overflow-y: auto/);
    expect(rule(pop, '.sb-library')).not.toMatch(/overflow/);
  });
});

describe('the pages after the first', () => {
  it('take one row more when only a few pixels are missing (an iPhone 16 Pro had room for a sixth: 16 px short)', () => {
    expect(pitchFor(625, 81, 31)).toEqual({ rows: 6, gap: 27 });
  });
  it('keep the first page’s rows where they fit as they are, and never squeeze them', () => {
    expect(pitchFor(680, 81, 31)).toEqual({ rows: 6, gap: 31 });
    expect(pitchFor(560, 81, 31)).toEqual({ rows: 5, gap: 31 });
    expect(pitchFor(90, 81, 31)).toEqual({ rows: 1, gap: 31 });
  });
});

describe('an icon’s tile', () => {
  it('paints its colours past its lower edge: they started again there on some rows, a light line under a round icon', () => {
    expect(rule(pop, '.app-icon::before')).toMatch(/background: var\(--tile\);[^}]*background-size: 100% calc\(100% \+ 1px\);/s);
  });
});
