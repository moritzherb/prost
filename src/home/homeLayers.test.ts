import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { gridFor } from './useRows';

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

describe('the grid of a home page', () => {
  it('has the rows the phone has room for, and shares what is left between them', () => {
    // The room and an app's height on an iPhone SE, a 17 Pro and a 17 Pro Max.
    expect(gridFor(486, 77)).toEqual({ rows: 5, gap: 25 });
    expect(gridFor(625, 81)).toEqual({ rows: 6, gap: 27 });
    expect(gridFor(704, 84)).toEqual({ rows: 7, gap: 19 });
  });
  it('a bigger phone never has fewer rows, and no phone has them squeezed or cut off', () => {
    let before = 0;
    for (let room = 200; room < 1300; room++) {
      const { rows, gap } = gridFor(room, 81);
      expect(rows).toBeGreaterThanOrEqual(before);
      expect(gap).toBeGreaterThanOrEqual(16);
      expect(rows * 81 + (rows - 1) * gap).toBeLessThanOrEqual(room);
      before = rows;
    }
    expect(before).toBeGreaterThan(7);
  });
  it('is one row where there is hardly any room', () => {
    expect(gridFor(90, 81).rows).toBe(1);
    expect(gridFor(-40, 81).rows).toBe(1);
  });
});

describe('the widgets', () => {
  it('end with their names where the second row of apps ends: the gap below is the one between two rows', () => {
    const at = pop.indexOf('\n.os-home.ios .sb-widgets {');
    expect(pop.slice(at, pop.indexOf('}', at))).toContain('height: calc(2 * var(--sb-cell) + var(--sb-row-gap));');
    const cell = rule(pop, '.sb-widget');
    expect(cell).toMatch(/display: flex;\s*flex-direction: column;/);
    // The same gap to the name as an app has, and the widget has all the room above it.
    expect(cell).toContain(/gap: \d+px;/.exec(rule(pop, '.app'))![0]);
    const widget = rule(pop, '.sb-widget .widget');
    expect(widget).toContain('flex: 1;');
    expect(widget).not.toContain('aspect-ratio');
  });
});

describe('an icon’s tile', () => {
  it('paints its colours past its lower edge: they started again there on some rows, a light line under a round icon', () => {
    expect(rule(pop, '.app-icon::before')).toMatch(/background: var\(--tile\);[^}]*background-size: 100% calc\(100% \+ 1px\);/s);
  });
});
