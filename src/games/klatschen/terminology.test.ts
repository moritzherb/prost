import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { translate } from '../../i18n';
import kippen from '../../i18n/de/klatschen';
import { STORE } from '../../i18n/store';

/*
 * Rulebreaker's own word for drinking is "kippen" in German and "kip" in English. The old
 * "klatschen" / "clap" wording must not come back. The one exception is the Seven card, where
 * players really clap their hands.
 */
const HANDS_EN = 'Count round the table. Instead of any number with a 7 in it or that 7 goes into, clap your hands. Whoever slips kips 2.';
const HANDS_DE = 'Reihum zählen. Statt jeder Zahl mit einer 7 oder durch 7 teilbar wird in die Hände geklatscht. Wer patzt, kippt 2.';

const keys = Object.keys(kippen);
const store = keys.filter((k) => STORE[k]).map((k) => STORE[k]);

describe('Rulebreaker terminology: kippen / kip', () => {
  it('German text never uses "klatschen"', () => {
    const shown = [...Object.values(kippen), ...store.map((s) => s.de)];
    expect(shown.filter((x) => /klatsch/i.test(x) && x !== HANDS_DE)).toEqual([]);
    expect(kippen[HANDS_EN]).toBe(HANDS_DE);
  });

  it('English text never uses "clap"', () => {
    const shown = [...keys, ...store.map((s) => s.en)];
    expect(shown.filter((x) => /\bclap/i.test(x) && x !== HANDS_EN)).toEqual([]);
  });

  it('no string in the game folder uses the old wording', () => {
    const dir = __dirname;
    const literals = readdirSync(dir)
      .filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.'))
      .flatMap((f) => [...readFileSync(join(dir, f), 'utf8').matchAll(/(['"`])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]));
    // Ids, file names and storage keys ("klatschen", "klatschen-deck", "./Klatschen") stay as they are.
    const text = literals.filter((s) => /\s/.test(s) && s !== HANDS_EN);
    expect(text.filter((s) => /klatsch|\bclap/i.test(s))).toEqual([]);
  });

  it('"kippen" only means drinking: pouring into the middle glass is "gießen"', () => {
    const shown = [...Object.values(kippen), ...store.map((s) => s.de)];
    expect(shown.filter((x) => /kipp\w* einen Schluck/i.test(x))).toEqual([]);
    expect(translate('de', 'Pour a splash from your glass into the one in the middle. Whoever draws the 4th one kips the whole glass.', undefined, false))
      .toBe('Gieß einen Schluck aus deinem Glas in das in der Mitte. Wer das 4. zieht, kippt das ganze Glas.');
  });

  it.each([
    // [English, German on the web]
    ['Never say drink. Kip.', 'Sag nie trinken. Kipp.'],
    ['Never say “drink”. Say “kip” instead.', 'Sag nie „trinken“. Sag stattdessen „kippen“.'],
    ['“Kip” means drink: “kip 2” is two sips.', '„Kippen“ heißt trinken: „Kipp 2“ sind zwei Schlucke.'],
    ['You kip 2.', 'Du kippst 2.'],
    ['Everyone kips 1.', 'Alle kippen 1.'],
    ['Against the player on your left. The loser kips 2.', 'Gegen deinen linken Nachbarn. Wer verliert, kippt 2.'],
    ['Pick someone who kips 2.', 'Bestimm jemanden, der 2 kippt.'],
    ['Pick a buddy: every time you kip, they kip too. Until the next buddy card.', 'Wähl einen Partner: Immer wenn du kippst, kippt er mit. Bis zur nächsten Partner-Karte.'],
    ['Everyone starts kipping, you first. Nobody may stop before the person on their right has stopped.', 'Alle fangen an zu kippen, du zuerst. Keiner darf aufhören, bevor sein rechter Nachbar aufgehört hat.'],
    ['The player on your right asks you a question. Answer honestly or kip 3.', 'Dein rechter Nachbar stellt dir eine Frage. Antworte ehrlich oder kipp 3.'],
    ['Kip glass', 'Kippglas'],
    ['{n} of 4 kip glasses drawn', '{n} von 4 Kippgläsern gezogen'],
  ])('web: %s', (en, de) => {
    expect(translate('en', en, undefined, false)).toBe(en);
    expect(translate('de', en, undefined, false)).toBe(de);
  });

  it.each([
    // [key, store English, store German]
    ['Everyone starts kipping, you first. Nobody may stop before the person on their right has stopped.', 'Everyone kips 1, you first.', 'Alle kippen 1, du zuerst.'],
    ['{name} kips the glass', '{name} kips 3!', '{name} kippt 3!'],
    ['You kip the whole glass in the middle. Down in one', 'You kip 3. The game is over.', 'Du kippst 3. Das Spiel ist vorbei.'],
    ['There are 4 kip glass cards. Each one: pour a splash from your glass into the one in the middle.', 'There are 4 kip glass cards. Each one: kip 2.', 'Es gibt 4 Kippglas-Karten. Bei jeder kippst du 2.'],
  ])('store: %s', (key, en, de) => {
    expect(translate('en', key, undefined, true)).toBe(en);
    expect(translate('de', key, undefined, true)).toBe(de);
  });
});
