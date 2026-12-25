import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { show } from '../testDom';
import RuleNote from './RuleNote';

const css = readFileSync('src/components/RuleNote.css', 'utf8');
const rule = (sel: string) => css.slice(css.indexOf(`\n${sel} {`), css.indexOf('}', css.indexOf(`\n${sel} {`)));

it('the note lies at the top, clear of every keyboard: nothing has to move for it', async () => {
  const { box, close } = await show(<RuleNote title="A rule" max={60} color="#fc0" onSave={() => {}} />);
  const over = box.querySelector('.rule-note-over')!;
  expect(over.hasAttribute('data-still')).toBe(true);
  expect(over.querySelector('.rule-note')!.hasAttribute('data-lift')).toBe(false);
  // Right under the bar.
  expect(rule('.rule-note-over')).toMatch(/padding: calc\(max\(8px, env\(safe-area-inset-top\)\) \+ 62px\) var\(--gutter\) 0;/);
  expect(rule('.rule-note-over')).not.toMatch(/center/);
  await close();
});
