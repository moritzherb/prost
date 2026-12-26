import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/* The cards of the hand had a width of their own: on a short phone they lay over the middle. */
const css = readFileSync(new URL('../../styles/global.css', import.meta.url), 'utf8');

describe('Thirty-One, your hand', () => {
  it('draws the cards at the size the hand keeps room for', () => {
    expect(css).toMatch(/\.hr-player \.hr-fan \{\s*--cw: clamp\(/);
    expect(css).toMatch(/\.hr-fan \.pcard \{\s*--cw: inherit;/);
  });

  it('hides the last move on a short phone, after the rule that shows it', () => {
    const shown = css.indexOf('.hr-player .hr-last {\n  display: block;');
    expect(shown).toBeGreaterThan(0);
    expect(css.indexOf('@media (max-height: 700px) {\n  .hr-player .hr-last {\n    display: none;', shown)).toBeGreaterThan(shown);
  });
});
