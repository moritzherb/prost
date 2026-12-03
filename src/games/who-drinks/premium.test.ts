import { describe, expect, it } from 'vitest';
import { CLASSIC } from '../../premium/deck';
import { FATES } from './fates';
import { allowedWho, cleanWho, CLASSIC_WHO, wheelPool } from './premium';

describe('Who Drinks? Premium', () => {
  it('the classic wheel: the classic fates, nothing else', () => {
    const pool = wheelPool(CLASSIC_WHO, false);
    expect(pool).toHaveLength(FATES.length);
    expect(pool.every((x) => x.kind === 'fate')).toBe(true);
  });

  it('packs and cards of your own join the classic fates', () => {
    const w = cleanWho({ deck: { packs: [CLASSIC, 'party'], custom: [{ id: 'a', text: 'Juggle', cat: '' }] } });
    const pool = wheelPool(w, true);
    expect(pool.filter((x) => x.kind === 'fate')).toHaveLength(FATES.length);
    expect(pool.filter((x) => x.kind === 'card')).toHaveLength(8 + 1);
    // Without Premium, only the classic fates.
    expect(wheelPool(w, false)).toHaveLength(FATES.length);
  });

  it('points or harmless tasks: never a drinking fate; nothing picked: all the Premium packs', () => {
    const w = cleanWho({ scoring: 'harmless', deck: { packs: [CLASSIC] } });
    const pool = wheelPool(w, true);
    expect(pool.length).toBeGreaterThan(0);
    expect(pool.every((x) => x.kind === 'card')).toBe(true);
    expect(wheelPool({ ...w, scoring: 'points' }, true).every((x) => x.kind === 'card')).toBe(true);
  });

  it('only real values; without Premium the classic wheel', () => {
    expect(cleanWho({ scoring: 'x' })).toEqual(CLASSIC_WHO);
    const w = cleanWho({ scoring: 'points', deck: { packs: ['party'] } });
    expect(allowedWho(w, () => false)).toEqual(CLASSIC_WHO);
    expect(allowedWho(w, (id) => id === 'who-drinks.scoring').scoring).toBe('points');
  });
});
