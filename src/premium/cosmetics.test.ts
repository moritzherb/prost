import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COSMETICS, owns, selectCosmetic, selectedCosmetic } from './cosmetics';
import type { Entitlement } from './entitlements';

const premium = new Set<Entitlement>(['premium']);
const free = new Set<Entitlement>();
let mem: Map<string, string>;

beforeEach(() => {
  mem = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
});

describe('cosmetics', () => {
  it('has one free card back and Premium ones', () => {
    const backs = COSMETICS.filter((c) => c.category === 'card-back');
    expect(backs.filter((c) => c.requires == null).map((c) => c.id)).toEqual(['classic']);
    expect(backs.filter((c) => c.requires === 'premium').length).toBeGreaterThan(0);
  });

  it('has one look of every kind that only Dice buy, and Premium most of the others', () => {
    for (const cat of new Set(COSMETICS.map((c) => c.category))) {
      const paid = COSMETICS.filter((c) => c.category === cat && c.requires != null);
      const dice = paid.filter((c) => !owns(c, premium));
      expect([cat, dice.length]).toEqual([cat, 1]);
      expect(paid.length - dice.length).toBeGreaterThan(1);
      expect(owns(dice[0], new Set<Entitlement>([`shop_item:${cat}.${dice[0].id}`]))).toBe(true);
    }
  });

  it('shows a picked Premium back only while it is owned', () => {
    mem.set('prost:cosmetics', JSON.stringify({ 'card-back': 'neon' }));
    expect(selectedCosmetic('card-back', premium)).toBe('neon');
    expect(selectedCosmetic('card-back', free)).toBe('classic');
  });

  it('falls back on junk', () => {
    mem.set('prost:cosmetics', '"oops"');
    expect(selectedCosmetic('card-back', premium)).toBe('classic');
    mem.set('prost:cosmetics', JSON.stringify({ 'card-back': 'nope' }));
    expect(selectedCosmetic('card-back', premium)).toBe('classic');
  });

  it('a Premium look bought in the shop is owned without Premium, that one look only', () => {
    const bought = new Set<Entitlement>(['shop_item:card-back.gold']);
    expect(selectCosmetic('card-back', 'gold', bought)).toBe(true);
    expect(selectedCosmetic('card-back', bought)).toBe('gold');
    expect(selectCosmetic('card-back', 'neon', bought)).toBe(false);
    expect(selectCosmetic('wheel', 'gold', bought)).toBe(false);
  });

  it('won’t pick what isn’t owned', () => {
    expect(selectCosmetic('card-back', 'neon', free)).toBe(false);
    expect(mem.has('prost:cosmetics')).toBe(false);
    expect(selectCosmetic('card-back', 'neon', premium)).toBe(true);
    expect(selectedCosmetic('card-back', premium)).toBe('neon');
  });
});

describe('box and dice designs', () => {
  it('has a free default and Premium ones for the box and the dice', () => {
    for (const cat of ['box', 'dice'] as const) {
      const items = COSMETICS.filter((c) => c.category === cat);
      expect(items.filter((c) => c.requires == null)).toHaveLength(1);
      expect(items.some((c) => c.requires === 'premium')).toBe(true);
    }
  });
  it('gives the dice colours of the picked design, the classic ones when it isn’t owned', async () => {
    const { diceLook } = await import('./cosmetics');
    mem.set('prost:cosmetics', JSON.stringify({ dice: 'ruby' }));
    expect(diceLook(premium)).not.toEqual(diceLook(free));
    expect(diceLook(free)).toEqual(diceLook(new Set()));
  });
  it('keeps every dice design readable: pips stand out from the body', async () => {
    const { DICE_LOOKS } = await import('./cosmetics');
    const lum = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    for (const [id, look] of Object.entries(DICE_LOOKS)) expect(Math.abs(lum(look.body) - lum(look.pip)), id).toBeGreaterThan(100);
  });
});

describe('Party worlds', () => {
  it('free: each board’s own world; Premium worlds only while owned', async () => {
    const { partyWorld, PARTY_WORLDS } = await import('./cosmetics');
    expect(partyWorld(free)).toBeNull();
    mem.set('prost:cosmetics', JSON.stringify({ 'party-world': 'neon' }));
    expect(partyWorld(premium)).toEqual(PARTY_WORLDS.neon);
    expect(partyWorld(free)).toBeNull();
    expect(COSMETICS.filter((c) => c.category === 'party-world' && c.requires == null).map((c) => c.id)).toEqual(['board']);
  });
});

describe('dice and tables in the DOM dice games', () => {
  it('ivory dice change nothing; a design gives every part its colour', async () => {
    const { diceVars } = await import('./cosmetics');
    expect(diceVars('ivory')).toEqual({});
    const ruby = diceVars('ruby');
    expect(Object.keys(ruby).sort()).toEqual(['--die-face', '--die-ink', '--die-ink-red', '--die-pip', '--die-pip-one', '--die-side']);
    // On a coloured die the red faces use the pip colour too: red on ruby would not read.
    expect(ruby['--die-ink-red']).toBe(ruby['--die-ink']);
  });
  it('tables: one free (each game’s own), Premium ones', () => {
    const tables = COSMETICS.filter((c) => c.category === 'table');
    expect(tables.filter((c) => c.requires == null).map((c) => c.id)).toEqual(['own']);
    expect(tables.filter((c) => c.requires === 'premium').length).toBeGreaterThanOrEqual(3);
  });
});

describe('throw characters', () => {
  it('the free pigs keep exactly their classic colours', async () => {
    const { THROW_LOOKS } = await import('./cosmetics');
    expect(THROW_LOOKS.pig).toEqual({ kind: 'pig', body: ['#f8bfcb', '#f0a5b6', '#de8299'], limb: ['#f2aabb', '#d4778f'], snout: ['#f7b9c7', '#e08aa0'], outline: '#cf6684' });
  });
});

describe('card reveals', () => {
  it('the free flip is exactly the classic Kings Cup flip, with the flight from the ring', async () => {
    const { REVEALS, revealLook } = await import('./cosmetics');
    expect(REVEALS.flip).toEqual({ frames: [{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(360deg)' }], duration: 650, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', flight: true });
    expect(revealLook(free)).toBe(REVEALS.flip);
  });

  it('a Premium reveal shows only while it is owned, and every one ends face up', async () => {
    const { REVEALS, revealLook } = await import('./cosmetics');
    expect(selectCosmetic('reveal', 'spin', free)).toBe(false);
    expect(selectCosmetic('reveal', 'spin', premium)).toBe(true);
    expect(revealLook(premium)).toBe(REVEALS.spin);
    expect(revealLook(free)).toBe(REVEALS.flip);
    for (const r of Object.values(REVEALS)) expect(String(r.frames.at(-1)!.transform)).toMatch(/rotateY\(360deg\)/);
    expect(COSMETICS.filter((c) => c.category === 'reveal').map((c) => c.id)).toEqual(Object.keys(REVEALS));
  });
});
