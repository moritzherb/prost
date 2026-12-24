import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { glyphNode } from '../../lib/glyphs';
import Pig from './Pigs';

describe('the pigs', () => {
  // The body's outline starts at x 24 (lying on a side) or x 22 (from above): the tail starts on it.
  it('keeps every tail joined to the body, in every pose', () => {
    let seen = 0;
    for (const pose of ['side-dot', 'side', 'back', 'standing', 'snout', 'jowl'] as const) {
      for (const lookId of ['pig', 'cow']) {
        const svg = renderToStaticMarkup(<Pig pose={pose} lookId={lookId} />);
        const tails = [...svg.matchAll(/<path d="M(\d+) 40[^"]*" fill="none" stroke="#(?:d9738f|9b958a)"|<path d="M(\d+) 40h-\d+" stroke="#9b958a"/g)];
        for (const [, a, b] of tails) expect(Number(a ?? b), `${lookId} ${pose}`).toBeGreaterThanOrEqual(23);
        seen += tails.length;
      }
    }
    // Pig: 6 poses; cow: back and standing (its profile tail hangs down from x 24).
    expect(seen).toBe(8);
  });

  it('sniffs the points put in the pen with a pig’s snout', () => {
    expect(glyphNode('snout')).toHaveLength(3);
    const src = readFileSync(join(__dirname, 'Schweinerei.tsx'), 'utf8');
    expect(src).toMatch(/className="fk-bank-icon" aria-hidden>\s*<Glyph name="snout" \/>/);
    expect(src).toMatch(/setSniff\(\{ who: g\.turn, at: Date\.now\(\) \}\);\s*setG\(bank\(g\)\);/);
    const css = readFileSync(join(__dirname, '../../styles/global.css'), 'utf8');
    expect(css).toMatch(/\.sw-sniff \{[^}]*animation: sw-sniff/);
    // Points put in the pen: the score's whole bubble is the snout, its edge the rim, not a small one in the middle.
    expect(css).toMatch(/\.sw-sniff \{[^}]*inset: 0;[^}]*box-shadow: inset 0 0 0 3px/);
    expect(css).toMatch(/\.sw-sniff::before,\s*\.sw-sniff::after \{[^}]*height: 50%;[^}]*animation: sw-sniff 1\.1s/);
  });
});
