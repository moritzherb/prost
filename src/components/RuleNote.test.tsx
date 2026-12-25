import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { show } from '../testDom';
import RuleNote from './RuleNote';

const css = readFileSync('src/components/RuleNote.css', 'utf8');
const rule = (sel: string) => css.slice(css.indexOf(`\n${sel} {`), css.indexOf('}', css.indexOf(`\n${sel} {`)));

it('the note lies in the middle of the screen, and the keyboard only lifts the note', async () => {
  const { box, close } = await show(<RuleNote title="A rule" max={60} color="#fc0" onSave={() => {}} />);
  const over = box.querySelector('.rule-note-over')!;
  expect(over.hasAttribute('data-still')).toBe(true);
  expect(over.querySelector('.rule-note')!.hasAttribute('data-lift')).toBe(true);
  // As tall as the screen without the keyboard, also where the keyboard makes the window smaller; as much room above as below.
  expect(rule('.rule-note-over')).toContain('height: var(--app-h, 100dvh);');
  expect(rule('.rule-note-over')).toContain('align-content: center;');
  expect(rule('.rule-note-over')).toMatch(/padding: calc\([^;]*\) var\(--gutter\);/);
  expect(rule('.rule-note')).toMatch(/transition: transform /);
  await close();
});
