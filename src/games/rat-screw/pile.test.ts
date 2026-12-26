import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync('src/styles/global.css', 'utf8');
/** Every rule whose selector list names `part` (its selectors and declarations). */
const rules = (part: string) => [...css.matchAll(/(?:^|\n)([^{}@]+)\{([^{}]*)\}/g)].filter(([, sel]) => sel.includes(part)).map(([, sel, body]) => ({ sel, body }));

/*
 * A pile is up to 50 cards on top of each other, four piles on the screen. Drawn and moved card by
 * card, every slap brought the game to some 10 pictures a second.
 */
it('a pile lifts as one piece, and only its visible cards carry the printed back', () => {
  const lift = rules('.rs-stack.got').filter((r) => /animation: rs-lift/.test(r.body));
  expect(lift.map((r) => r.sel.trim().split('\n').at(-1))).toEqual(['.rs-stack.got .rs-pile']);
  const printed = rules('.rs-stack i').filter((r) => /var\(--back-classic\)/.test(r.body));
  expect(printed).toHaveLength(1);
  for (const one of printed[0].sel.split('*/').at(-1)!.split(',')) expect(one.trim()).toMatch(/^\.rs-stack i\.(top|rs-give|rs-get)$/);
});
