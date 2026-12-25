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

it('a page whose field no keyboard covers stands still: room for the keyboard is only added where there is some (an empty box would still bring the gap before it, and lift centred pages by half of it)', () => {
  const room = [...css.matchAll(/([^{}]+)\{[^{}]*height: var\(--kb, 0px\);[^{}]*\}/g)].map((m) => m[1].trim());
  expect(room).toHaveLength(1);
  expect(room[0]).toMatch(/#root\[style\*='--kb'\] /);
});
