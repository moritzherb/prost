import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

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
  it('stays put when pulled down at its top (the pull opens its search)', () => {
    expect(pop).toMatch(/\.os-home\.ios \.sb-library \{[^}]*overscroll-behavior-y: none;/);
  });
});
