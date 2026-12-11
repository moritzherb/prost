import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanPreset, deletePreset, importPreset, listPresets, PresetError, renamePreset, savePreset, type Preset } from './presets';

type Rules = { rounds: number };
const expect_ = { game: 'number-flip', kind: 'challenge', data: (d: unknown) => (d && typeof (d as Rules).rounds === 'number' ? { rounds: (d as Rules).rounds } : null) };
const preset = (over: Partial<Preset<Rules>> = {}): Preset<Rules> => ({ v: 1, id: 'p1', game: 'number-flip', kind: 'challenge', name: 'Mine', data: { rounds: 3 }, updatedAt: 1, ...over });

beforeEach(() => {
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
});

describe('cleanPreset', () => {
  it('keeps a good preset and trims its name to 40', () => {
    expect(cleanPreset(preset({ name: `  ${'x'.repeat(50)} ` }), expect_)?.name).toBe('x'.repeat(40));
  });
  it('rejects another version, game or kind, and bad data', () => {
    expect(cleanPreset({ ...preset(), v: 2 }, expect_)).toBeNull();
    expect(cleanPreset(preset({ game: 'palace' }), expect_)).toBeNull();
    expect(cleanPreset(preset({ kind: 'deck' }), expect_)).toBeNull();
    expect(cleanPreset({ ...preset(), data: { rounds: 'x' } }, expect_)).toBeNull();
    expect(cleanPreset('junk', expect_)).toBeNull();
  });
});

describe('importPreset', () => {
  it('says why a shared preset can’t be used', () => {
    const err = (raw: unknown) => {
      try {
        importPreset(raw, expect_);
        return null;
      } catch (e) {
        return (e as PresetError).kind;
      }
    };
    expect(err({ ...preset(), v: 9 })).toBe('version');
    expect(err(preset({ game: 'palace' }))).toBe('game');
    expect(err({ ...preset(), data: null })).toBe('shape');
    expect(importPreset(preset(), expect_).data).toEqual({ rounds: 3 });
  });
});

describe('saved presets', () => {
  it('save, list, rename, delete', () => {
    savePreset(preset());
    savePreset(preset({ id: 'p2', kind: 'other' }));
    expect(listPresets('number-flip', 'challenge').map((p) => p.id)).toEqual(['p1']);
    renamePreset('p1', 'Renamed');
    expect(listPresets('number-flip', 'challenge')[0].name).toBe('Renamed');
    deletePreset('p1');
    expect(listPresets('number-flip', 'challenge')).toEqual([]);
  });
  it('keeps at most 50 per game and kind', () => {
    for (let i = 0; i < 50; i++) expect(savePreset(preset({ id: `p${i}` }))).toBe(true);
    expect(savePreset(preset({ id: 'one-too-many' }))).toBe(false);
    expect(savePreset(preset({ id: 'p3', name: 'update ok' }))).toBe(true);
  });
  it('survives damaged storage', () => {
    localStorage.setItem('prost:presets', '{"v":1,"items":"oops"}');
    expect(listPresets('number-flip', 'challenge')).toEqual([]);
  });
});

describe('shared presets', () => {
  it('a fetched shared preset imports, under an id of its own code', async () => {
    const { sharedPreset } = await import('../net/cloud');
    const raw = sharedPreset('ABC234', { game: 'number-flip', kind: 'challenge', version: 1, name: 'From Lena', data: { rounds: 3 } });
    const p = importPreset(raw, expect_);
    expect(p.id).toBe('shared-ABC234');
    expect(p.name).toBe('From Lena');
  });
});
