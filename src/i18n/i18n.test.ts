import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { systemLang, translate } from '.';
import de from './de';
import { ONE } from './one';
import { BANNED } from './store';

/** Every t('…') / tx('…') literal in the source, with the file it came from. */
function literals(dir: string, found: { text: string; file: string }[] = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name !== 'i18n') literals(path, found);
      continue;
    }
    if (!/\.tsx?$/.test(name) || name.endsWith('.test.ts')) continue;
    const src = readFileSync(path, 'utf8');
    const re = /\btx?\(\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")/g;
    for (const m of src.matchAll(re)) {
      const raw = m[1] ?? m[2];
      found.push({ text: raw.replace(/\\(['"\\])/g, '$1'), file: path });
    }
  }
  return found;
}

describe('i18n', () => {
  it('replaces placeholders', () => {
    expect(translate('en', 'Next: {name} →', { name: 'Lena' })).toBe('Next: Lena →');
  });

  it('drops a tag after @ in English and looks the tagged text up in German', () => {
    expect(translate('en', 'Fool@card', undefined, false)).toBe('Fool');
    expect(translate('de', 'Fool@card', undefined, false)).toBe('Narr');
    expect(translate('de', 'Fool', undefined, false)).toBe('Arschloch');
  });

  it('falls back to English', () => {
    expect(translate('de', 'This text has no translation yet')).toBe('This text has no translation yet');
  });

  it('follows the phone: German on a German one, English on any other', () => {
    expect(systemLang()).toBe('en'); // src/testSetup.ts, whatever the computer speaks
    for (const [language, lang] of [['de-AT', 'de'], ['de', 'de'], ['en-US', 'en'], ['fr-FR', 'en']]) {
      vi.stubGlobal('navigator', { language });
      expect(systemLang()).toBe(lang);
    }
    vi.unstubAllGlobals();
  });

  it('says one of a thing in the singular', () => {
    expect(translate('en', '{n} cards', { n: 1 }, false)).toBe('1 card');
    expect(translate('de', '{from} gives {to} {n} cards.', { from: 'Lea', to: 'Tim', n: 1 }, true)).toBe('Lea gibt Tim 1 Karte.');
    expect(translate('de', '{n} cards', { n: 2 }, false)).toBe('2 Karten');
  });

  it('has only singulars of texts the app really has, with the same placeholders and nothing the store app may not say', () => {
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => k !== 'n').sort().join(',');
    const broken = Object.entries(ONE).filter(([key, one]) => !(key in de) || names(one.en) !== names(key) || names(one.de) !== names(key) || BANNED.en.test(one.en) || BANNED.de.test(one.de));
    expect(broken.map(([key]) => key)).toEqual([]);
  });

  it('has a German translation for every t()/tx() string', () => {
    const missing = literals(join(__dirname, '..'))
      .filter(({ text }) => !(text in de))
      .map(({ text, file }) => `${file.split('/src/')[1]}: ${text}`);
    expect([...new Set(missing)]).toEqual([]);
  });

  it('has no German in the texts of the English app', () => {
    const german = literals(join(__dirname, '..'))
      .map(({ text }) => text)
      .filter((text) => /\b(dazwischen|werfen|und|oder|nicht|das|ist|eine[nrs]?|mit|für)\b/i.test(text));
    expect([...new Set(german)]).toEqual([]);
  });

  it('keeps the placeholders in every translation', () => {
    const broken = Object.entries(de).filter(([en, gr]) => {
      const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
      return names(en) !== names(gr);
    });
    expect(broken).toEqual([]);
  });
});
