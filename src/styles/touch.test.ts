import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const sheet = ['global.css', 'pop.css'].map((name) => readFileSync(join(__dirname, name), 'utf8')).join('\n');

/* Every target at least 44 tall for the finger (global.css, top), however small it looks. */
it.each(['nf-pill', 'gn-del', 'la-mark', 'sb-search'])('.%s has a place to tap 44 tall', (name) => {
  const rules = [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const own = rules.filter(([, to, what]) => to.split(',').some((x) => x.trim().endsWith(`.${name}`)) && /[^-]height: \d/.test(what)).map(([, , what]) => Number(/[^-]height: (\d+)/.exec(what)![1]));
  const area = rules.find(([, to, what]) => to.includes(`.${name}::before`) && /height: 44px/.test(what) && /position: absolute/.test(what));
  expect(Math.min(...own)).toBeLessThan(44); // (else this line and the rule can go)
  expect(area).toBeDefined();
});
