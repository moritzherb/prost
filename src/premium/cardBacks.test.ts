import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every line of the style files in and under these folders. */
const lines = (...dirs: string[]) =>
  dirs.flatMap((d) =>
    readdirSync(join(__dirname, d), { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.css'))
      .flatMap((f) => readFileSync(join(__dirname, d, f), 'utf8').split('\n').map((line, i) => ({ line, at: `${f}:${i + 1}` })))
  );

/* A Premium card back must reach every face-down card in every game: each place that paints the
   classic back does it through var(--back-art, …), which the picked design sets. */
describe('card backs', () => {
  it('every classic back can take the picked design', () => {
    const bare = lines('../styles', '../games')
      .filter(({ line }) => /background:.*var\(--card-back\)/.test(line) && !/var\(--back-art,/.test(line));
    expect(bare.map((b) => b.at)).toEqual([]);
  });

  it('no game draws a striped back of its own: a face-down card is the plain one with the die', () => {
    expect(lines('../games').filter(({ line }) => /repeating-linear-gradient/.test(line)).map((l) => l.at)).toEqual([]);
  });
});
