import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync('src/styles/global.css', 'utf8');
/** What the keyframes `name` change. */
const moved = (name: string) => {
  const at = css.indexOf(`@keyframes ${name} {`);
  expect(at, name).toBeGreaterThan(0);
  return [...new Set([...css.slice(at, css.indexOf('\n}\n', at)).matchAll(/^\s+([a-z-]+):/gm)].map((m) => m[1]))];
};

it('the glow over the whole table and the ring round the buzzer run on the phone’s animator, nothing is painted anew', () => {
  for (const name of ['mx-glow', 'mx-glow-left', 'pq-ring']) for (const what of moved(name)) expect(['opacity', 'transform'], name).toContain(what);
});

it('a field that gets the focus doesn’t have the whole page styled anew', () => {
  // `:has()` on no box in particular made every element on the page a suspect.
  expect(css).not.toMatch(/html\.kb-open [^{]*(^|\s):has\(/m);
});
