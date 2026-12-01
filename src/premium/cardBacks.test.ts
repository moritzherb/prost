import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/* A Premium card back must reach every face-down card in every game: each place that paints the
   classic back does it through var(--back-art, …), which the picked design sets. */
describe('card backs', () => {
  it('every classic back can take the picked design', () => {
    const dir = join(__dirname, '../styles');
    const bare = readdirSync(dir)
      .filter((f) => f.endsWith('.css'))
      .flatMap((f) => readFileSync(join(dir, f), 'utf8').split('\n').map((line, i) => ({ line, at: `${f}:${i + 1}` })))
      .filter(({ line }) => /background:.*var\(--card-back\)/.test(line) && !/var\(--back-art,/.test(line));
    expect(bare.map((b) => b.at)).toEqual([]);
  });
});
