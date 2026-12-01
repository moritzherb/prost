import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COSMETICS, selectCosmetic, selectedCosmetic } from './cosmetics';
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

  it('won’t pick what isn’t owned', () => {
    expect(selectCosmetic('card-back', 'neon', free)).toBe(false);
    expect(mem.has('prost:cosmetics')).toBe(false);
    expect(selectCosmetic('card-back', 'neon', premium)).toBe(true);
    expect(selectedCosmetic('card-back', premium)).toBe('neon');
  });
});
