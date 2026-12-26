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

  it('has one veil only: the finger brings the search itself, painted and out of sight until then', () => {
    expect(pop).not.toMatch(/sb-pull-dim|sb-peek/);
    expect(pop).toMatch(/\.os-search \{[^}]*opacity: 0;[^}]*will-change: opacity;/);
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
    // Two rows of the apps' own grid, all of their height.
    expect(readFileSync('src/home/Widgets.tsx', 'utf8')).toContain('span 2 / span 2`');
    expect(rule(pop, '.os-home.ios .os-grid > .os-widget')).toContain('align-self: stretch;');
    const cell = rule(pop, '.os-widget');
    expect(cell).toMatch(/display: flex;\s*flex-direction: column;/);
    // The same gap to the name as an app has, and the widget has all the room above it.
    expect(cell).toContain(/gap: \d+px;/.exec(rule(pop, '.app'))![0]);
    const widget = rule(pop, '.w-hold');
    expect(widget).toContain('flex: 1;');
    expect(widget).not.toContain('aspect-ratio');
    expect(rule(pop, '.w-hold > .widget')).toContain('height: 100%;');
  });
});

describe('an icon’s tile', () => {
  it('paints its colours past its lower edge: they started again there on some rows, a light line under a round icon', () => {
    expect(rule(pop, '.app-icon::before')).toMatch(/background: var\(--tile\);[^}]*background-size: 100% calc\(100% \+ 1px\);/s);
  });
});
