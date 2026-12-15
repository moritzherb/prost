import { describe, expect, it } from 'vitest';
import { newRoomCode, normalizeCode, peerIdFor } from './protocol';

describe('room codes', () => {
  it('are 4 easy-to-read characters', () => {
    for (let i = 0; i < 200; i++) expect(newRoomCode()).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
  });

  it('cleans up typed codes', () => {
    expect(normalizeCode(' k7q-f ')).toBe('K7QF');
    expect(normalizeCode('abcdef')).toBe('ABCD');
  });

  it('maps a code to a peer id', () => {
    expect(peerIdFor('K7QF')).toBe('prost-room-K7QF');
  });
});

describe('capabilities', () => {
  it('a phone without the rules capability is outdated; odd values are dropped', async () => {
    const { cleanCaps, outdated, RULES_CAP } = await import('./protocol');
    expect(cleanCaps([RULES_CAP, 7, '<x>', 'a'.repeat(40)])).toEqual([RULES_CAP]);
    expect(cleanCaps('rules-1')).toBeUndefined();
    expect(outdated([{ name: 'Old' }, { name: 'New', caps: [RULES_CAP] }]).map((m) => m.name)).toEqual(['Old']);
  });
});

describe('what the host takes from a guest', () => {
  it('drops anything that is not a known message of the right shape', async () => {
    const { cleanToHost } = await import('./protocol');
    expect(cleanToHost(null)).toBeNull();
    expect(cleanToHost('hello')).toBeNull();
    expect(cleanToHost({ t: 'admin' })).toBeNull();
    expect(cleanToHost({ t: 'hi' })).toBeNull();
    expect(cleanToHost({ t: 'hi', key: 7 })).toBeNull();
    expect(cleanToHost({ t: 'game' })).toBeNull();
    expect(cleanToHost({ t: 'hello', profile: { clientId: 'x' } })).toBeNull();
    expect(cleanToHost({ t: 'hello', profile: good, key: 5 })).toBeNull();
  });

  it('keeps only the known fields of a message', async () => {
    const { cleanToHost } = await import('./protocol');
    expect(cleanToHost({ t: 'sync', extra: 'x' })).toEqual({ t: 'sync' });
    expect(cleanToHost({ t: 'game', data: { move: 1 }, from: 'someone-else' })).toEqual({ t: 'game', data: { move: 1 } });
    expect(cleanToHost({ t: 'hi', key: 'k', profile: good })).toEqual({ t: 'hi', key: 'k' });
  });

  it("cleans a profile: sane sizes, a plain id, a small picture only, the capabilities it can read", async () => {
    const { cleanProfile } = await import('./protocol');
    expect(cleanProfile({ ...good, admin: true, host: true })).toEqual(good);
    expect(cleanProfile({ ...good, clientId: 'a b' })).toBeNull();
    expect(cleanProfile({ ...good, clientId: 'x'.repeat(65) })).toBeNull();
    expect(cleanProfile({ ...good, name: 'x'.repeat(41) })).toBeNull();
    expect(cleanProfile({ ...good, photo: 'javascript:alert(1)' })).toEqual(good);
    expect(cleanProfile({ ...good, photo: `data:image/jpeg;base64,${'a'.repeat(20_000)}` })).toEqual(good);
    expect(cleanProfile({ ...good, caps: ['sealed-1', '<x>'] })).toEqual({ ...good, caps: ['sealed-1'] });
  });
});

describe('games only sealed links take part in', () => {
  it('every room game but the two that show every phone the same', async () => {
    const { sealedOnly } = await import('./protocol');
    expect(sealedOnly('speed')).toBe(true);
    expect(sealedOnly('pub-quiz')).toBe(true);
    expect(sealedOnly('five-thousand')).toBe(false);
    expect(sealedOnly('cross-out')).toBe(false);
    expect(sealedOnly(null)).toBe(false);
  });
});

const good = { clientId: '2b6f-41aa', name: 'Ana', avatar: '🦊', color: '#ff6600' };
