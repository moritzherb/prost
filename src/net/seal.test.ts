import { describe, expect, it } from 'vitest';
import { admit, inOrder, isPublicKey, newKeyPair, pairKey, seal, sealContext, unseal } from './seal';

const hand = { hand: [{ value: 14, suit: 'hearts' }, { value: 2, suit: 'clubs' }] };

describe('sealed room messages', () => {
  it('host and guest derive the same key; the message opens only with it', async () => {
    const host = await newKeyPair();
    const guest = await newKeyPair();
    const atHost = await pairKey(host.priv, guest.pub);
    const atGuest = await pairKey(guest.priv, host.pub);
    const ctx = sealContext('to-guest', 'ABCD', 'guest-1');
    const box = await seal(atHost, hand, ctx);
    expect(await unseal(atGuest, box, ctx)).toEqual(hand);
  });

  it('carries nothing readable: no card, no field name', async () => {
    const host = await newKeyPair();
    const guest = await newKeyPair();
    const box = await seal(await pairKey(host.priv, guest.pub), hand, sealContext('to-guest', 'ABCD', 'g'));
    const wire = JSON.stringify(box);
    expect(wire).not.toContain('hand');
    expect(wire).not.toContain('hearts');
    expect(wire).not.toContain('value');
  });

  it('another phone in the room cannot open a message meant for someone else', async () => {
    const host = await newKeyPair();
    const victim = await newKeyPair();
    const snoop = await newKeyPair();
    const ctx = sealContext('to-guest', 'ABCD', 'victim');
    const box = await seal(await pairKey(host.priv, victim.pub), hand, ctx);
    // The snoop knows both public keys (they travel in the clear) but not either private key.
    expect(await unseal(await pairKey(snoop.priv, host.pub), box, ctx)).toBeUndefined();
    expect(await unseal(await pairKey(snoop.priv, victim.pub), box, ctx)).toBeUndefined();
  });

  it('a message is bound to its direction, room and guest', async () => {
    const host = await newKeyPair();
    const guest = await newKeyPair();
    const k = await pairKey(host.priv, guest.pub);
    const box = await seal(k, hand, sealContext('to-guest', 'ABCD', 'g'));
    expect(await unseal(k, box, sealContext('to-host', 'ABCD', 'g'))).toBeUndefined();
    expect(await unseal(k, box, sealContext('to-guest', 'WXYZ', 'g'))).toBeUndefined();
    expect(await unseal(k, box, sealContext('to-guest', 'ABCD', 'other'))).toBeUndefined();
  });

  it('a changed or broken message is refused', async () => {
    const host = await newKeyPair();
    const guest = await newKeyPair();
    const k = await pairKey(host.priv, guest.pub);
    const ctx = sealContext('to-host', 'ABCD', 'g');
    const box = await seal(k, { k: 'play' }, ctx);
    const flipped = { ...box, ct: (box.ct[0] === 'A' ? 'B' : 'A') + box.ct.slice(1) };
    expect(await unseal(k, flipped, ctx)).toBeUndefined();
    expect(await unseal(k, { iv: 'x', ct: 'y' }, ctx)).toBeUndefined();
    expect(await unseal(k, 'nonsense', ctx)).toBeUndefined();
  });

  it('public keys have one fixed shape', async () => {
    expect(isPublicKey((await newKeyPair()).pub)).toBe(true);
    expect(isPublicKey('short')).toBe(false);
    expect(isPublicKey({})).toBe(false);
  });
});

describe('who the host lets in as a member', () => {
  it('a new id with a key proves it; an old app without a key plays in the clear', () => {
    expect(admit(undefined, 'k'.repeat(87))).toBe('prove');
    expect(admit(undefined, undefined)).toBe('legacy');
  });

  it('an id bound to a key only comes back with that key', () => {
    const key = 'a'.repeat(87);
    expect(admit(key, key)).toBe('prove');
    expect(admit(key, 'b'.repeat(87))).toBe('reject');
    // Leaving the key out (pretending to be an old app) doesn't get round it.
    expect(admit(key, undefined)).toBe('reject');
    expect(admit(undefined, 'not a key')).toBe('reject');
  });
});

describe('in order', () => {
  it('runs async steps in the order they were queued, past a failing one', async () => {
    const run = inOrder();
    const out: number[] = [];
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    run(async () => {
      await wait(20);
      out.push(1);
    });
    run(async () => {
      throw new Error('x');
    });
    await run(async () => {
      out.push(3);
    });
    expect(out).toEqual([1, 3]);
  });
});
