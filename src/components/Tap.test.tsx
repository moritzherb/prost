import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import Tap from './Tap';

const html = (className: string) => renderToStaticMarkup(<Tap className={className} onClick={() => {}}>Lea</Tap>);

it('says that it is the chosen one, not only with its colour', () => {
  for (const chosen of ['pick-chip selected', 'setting-row on', 'seg-btn size-btn active']) expect(html(chosen)).toContain('aria-pressed="true"');
  for (const plain of ['pick-chip', 'pick-chip offline', 'big-btn']) expect(html(plain)).not.toContain('aria-pressed');
});

it('so does every plain button whose class shows that it’s chosen', () => {
  const silent: string[] = [];
  for (const [file, code] of Object.entries(import.meta.glob<string>(['../**/*.tsx', '!../**/*.test.tsx'], { query: '?raw', import: 'default', eager: true })))
    for (const [tag] of code.matchAll(/<button\b(?:[^>]|=>)*>/g))
      if (/\? '\s*(selected|on|active|picked)\b/.test(tag) && !/aria-(pressed|current|checked|selected|expanded)|role=/.test(tag)) silent.push(`${file}: ${tag.match(/className=.*/)?.[0]}`);
  expect(silent).toEqual([]);
});
