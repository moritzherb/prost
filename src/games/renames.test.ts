import { describe, expect, it } from 'vitest';
import { translate } from '../i18n';
import { searchGames } from '../home/search-logic';
import { GAMES } from './registry';

/*
 * Renamed games keep their ids: routes, saved setups, presets, stats, room messages and server
 * rows all use the id, so only the names people see change.
 */
const RENAMED: [id: string, en: string, de: string, storeEn: string, storeDe: string][] = [
  ['schweinerei', 'Pigs', 'Schweinerei', 'Pigs', 'Schweinerei'],
  ['arschloch', 'Fool', 'Arschloch', 'Fool', 'Bettler'],
  ['maexchen', 'Max und Moritz', 'Max und Moritz', 'Max und Moritz', 'Max und Moritz'],
  ['rat-screw', 'ERS', 'ERS', 'ERS', 'ERS'],
  ['klatschen', 'Rulebreaker', 'Klatschen', 'Rulebreaker', 'Klatschen'],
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
  });

  it('President ranks read Fool / Vice Fool in English and keep the German ranks', () => {
    expect(translate('en', 'Vice Fool', undefined, false)).toBe('Vice Fool');
    expect(translate('de', 'Fool', undefined, false)).toBe('Arschloch');
    expect(translate('de', 'Vice Fool', undefined, false)).toBe('Vize-Arschloch');
    expect(translate('de', 'Vice Fool', undefined, true)).toBe('Vize-Bettler');
  });
});
