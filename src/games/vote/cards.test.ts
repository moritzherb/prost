import { afterEach, describe, expect, it } from 'vitest';
import { setLang, t } from '../../i18n';
import { poolOf } from '../../premium/deck';
import { PACKS as TEN } from '../ten-but/packs';
import { PACKS as PRINCESS } from '../princess-treatment/packs';

afterEach(() => setLang('en'));

describe.each([
  ['He’s a 10/10, but…', TEN],
  ['Princess/King Treatment', PRINCESS],
])('%s', (_, packs) => {
  it.each(['en', 'de'] as const)('no card comes twice in a game with every pack (%s)', (lang) => {
    setLang(lang);
    const texts = poolOf({ packs: packs.map((p) => p.id), custom: [], off: [] }, packs, true).map((c) => t(c.text));
    expect(texts.filter((x, i) => texts.indexOf(x) !== i)).toEqual([]);
  });
});
