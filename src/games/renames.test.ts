import { describe, expect, it } from 'vitest';
import { translate } from '../i18n';
import de from '../i18n/de';
import { STORE } from '../i18n/store';
import { searchGames } from '../home/search-logic';
import { GAMES } from './registry';

/*
 * Renamed games keep their ids: routes, saved setups, presets, stats, room messages and server
 * rows all use the id, so only the names people see change.
 */
const RENAMED: [id: string, en: string, de: string, storeEn: string, storeDe: string][] = [
  ['schweinerei', 'Pigs', 'Pigs', 'Pigs', 'Pigs'],
  ['arschloch', 'Fool', 'Arschloch', 'Fool', 'Bettler'],
  ['maexchen', 'Max', 'Max', 'Max', 'Max'],
  ['rat-screw', 'ERS', 'ERS', 'ERS', 'ERS'],
  ['klatschen', 'Rulebreaker', 'Rulebreaker', 'Rulebreaker', 'Rulebreaker'],
  ['luck-of-the-irish', 'Luck', 'Glück', 'Luck', 'Glück'],
  ['reverse-charades', 'Pantomime', 'Pantomime', 'Pantomime', 'Pantomime'],
  ['double-trouble', 'Rows', 'Reihen', 'Rows', 'Reihen'],
];

describe('renamed games', () => {
  it.each(RENAMED)('%s keeps its id and shows its new name', (id, en, de, storeEn, storeDe) => {
    const game = GAMES.find((g) => g.id === id);
    expect(game).toBeDefined();
    expect(translate('en', game!.name, undefined, false)).toBe(en);
    expect(translate('de', game!.name, undefined, false)).toBe(de);
    expect(translate('en', game!.name, undefined, true)).toBe(storeEn);
    expect(translate('de', game!.name, undefined, true)).toBe(storeDe);
    expect(searchGames(en, GAMES, (g) => [translate('en', g.name, undefined, false)]).map((g) => g.id)[0]).toBe(id);
    expect(searchGames(de, GAMES, (g) => [translate('de', g.name, undefined, false)]).map((g) => g.id)[0]).toBe(id);
  });

  it('German search no longer finds a game by its old name', () => {
    // What the app searches: name, tagline and categories (home/Search.tsx).
    const text = (g: (typeof GAMES)[number]) => [translate('de', g.name, undefined, false), translate('de', g.tagline, undefined, false)];
    for (const old of ['Schweinerei', 'Klatschen', 'Mäxchen']) expect(searchGames(old, GAMES, text).map((g) => g.id)).toEqual([]);
  });

  it('President ranks read Fool / Vice Fool in English and Bettler / Vize-Bettler in German', () => {
    for (const store of [false, true]) {
      expect(translate('en', 'Fool@rank', undefined, store)).toBe('Fool');
      expect(translate('en', 'Vice Fool', undefined, store)).toBe('Vice Fool');
      expect(translate('de', 'Fool@rank', undefined, store)).toBe('Bettler');
      expect(translate('de', 'Vice Fool', undefined, store)).toBe('Vize-Bettler');
    }
    // The game itself keeps its German name on the web.
    expect(translate('de', 'Fool', undefined, false)).toBe('Arschloch');
  });

  it('no German or English text shows the old names', () => {
    const shown = [...Object.keys(de), ...Object.values(de), ...Object.values(STORE).flatMap((s) => [s.en, s.de])];
    for (const old of ['Schweinerei', 'Mäxchen', 'Maexchen', 'Moritz', 'Irish', 'Irisch', 'Charades', 'Scharade']) expect(shown.filter((x) => x.includes(old))).toEqual([]);
    // Rulebreaker's word for drinking is now "kippen" / "kip" (terminology.test.ts); "Klatschen" is gone.
    expect(shown.filter((x) => x === 'Klatschen')).toEqual([]);
  });
});
