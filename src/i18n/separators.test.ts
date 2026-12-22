import { describe, expect, it } from 'vitest';
import de from './de';

/*
 * A middle dot (·) only separates numbers in a compact stat row ("12 games · 3 wins"); between
 * words it goes (a comma, a colon or brackets instead). These are the texts allowed to keep one.
 */
const STAT_ROWS = new Set([
  '{score} · {left} to go',
  '{h} in hand · {p} in the pile',
  'Average {km} · best {best}',
  'Team {a}: {x} · Team {b}: {y}',
  'drank {drank} · gave {gave}',
  'Attempt {n} · {sips} sips',
  'This turn: {n} · Banked: {total}',
  'Chose {a} · Bought {b} · Drank {c}',
]);

describe('middle dots', () => {
  it('only separate numbers in stat rows, in English and in German', () => {
    const wrong = Object.entries(de).filter(([en, gr]) => (en.includes('·') || gr.includes('·')) && !STAT_ROWS.has(en));
    expect(wrong).toEqual([]);
  });

  it('every allowed stat row still exists', () => {
    expect([...STAT_ROWS].filter((en) => !(en in de))).toEqual([]);
  });
});
