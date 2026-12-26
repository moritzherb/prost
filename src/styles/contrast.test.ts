import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/* The text colours on the plain grounds, worked out from the stylesheets: at least 4.5:1 (WCAG AA). */

const css = (name: string) => readFileSync(join(__dirname, name), 'utf8');
const [base, pop, apple] = ['global.css', 'pop.css', 'apple.css'].map(css);

/** The --names a block sets; `at`: how the block starts. */
function block(sheet: string, at: string): Record<string, string> {
  const from = sheet.indexOf(`${at} {`);
  expect(from, at).toBeGreaterThan(-1);
  return Object.fromEntries([...sheet.slice(from, sheet.indexOf('}', from)).matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
}

const look = "html[data-look='pop']";
const light = { ...block(base, ':root'), ...block(pop, look), ...block(apple, look) };
const chosen = [block(base, ":root[data-theme='dark']"), block(pop, `${look}[data-theme='dark']`), block(apple, `${look}[data-theme='dark']`)];
const system = [block(base, ":root:not([data-theme='light'])"), block(pop, `${look}:not([data-theme='light'])`), block(apple, `${look}:not([data-theme='light'])`)];

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('text colours', () => {
  const themes: [string, Record<string, string>, string[]][] = [
    ['light', light, ['--bg', '--surface']],
    ['dark', Object.assign({}, light, ...chosen), ['--bg', '--surface', '--surface-2']],
    ["dark, as the phone's setting", Object.assign({}, light, ...system), ['--bg', '--surface', '--surface-2']],
  ];
  it.each(themes)('are readable on the plain grounds: %s', (_, colour, grounds) => {
    const weak = grounds.flatMap((ground) =>
      ['--ink', '--ink-2', '--muted', '--bad-ink', '--good-ink'].map((text) => ({ on: `${text} on ${ground}`, ratio: contrast(colour[text], colour[ground]) })),
    );
    expect(weak.filter((x) => x.ratio < 4.5)).toEqual([]);
  });

  it.each(themes)('the phone’s question ("Start over?") is as bright as the rest: %s', (_, colour) => {
    // Its line isn't greyed and small, and its red isn't the washed-out one for small print.
    expect(pop).toMatch(/\.os-alert p \{[^}]*font-size: 15px;[^}]*color: var\(--ink\);/);
    expect(pop).toMatch(/\.os-alert-btn\.danger \{\s*color: var\(--alert-red\);/);
    expect(contrast(colour['--alert-red'], colour['--surface'])).toBeGreaterThanOrEqual(4.5);
    expect(css('material.css')).not.toMatch(/\.os-alert p \{[^}]*color:/);
    expect(css('material.css')).not.toMatch(/\.os-alert-btn\.danger \{[^}]*--bad-ink/);
  });

  it('small green and red words use the inks made for text', () => {
    expect(base).toMatch(/\.stat-trend\.up \{\s*color: var\(--good-ink\);/);
    expect(css('premium.css')).toMatch(/\.nf-opt-note\.bad \{\s*color: var\(--bad-ink\);/);
  });
});
