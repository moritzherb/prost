import { describe, expect, it } from 'vitest';
import { admit, cleanFingerprint, fingerprint, hostKeyVerdict, inOrder, isPublicKey, LEGACY, newKeyPair, pairKey, safetyCode, seal, sealContext, seatVerdict, unseal } from './seal';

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

  it("an old app's seat stays open in the clear, and moves to the first key that proves it", () => {
    expect(admit(LEGACY, undefined)).toBe('legacy');
    expect(admit(LEGACY, 'a'.repeat(87))).toBe('prove');
  });
});

describe('seats', () => {
  const room = { hostId: 'host', locked: false };
  const key = 'a'.repeat(87);
  it("nobody takes the host's own id, with a key or without", () => {
    expect(seatVerdict('host', undefined, key, room)).toBe('host');
    expect(seatVerdict('host', undefined, undefined, room)).toBe('host');
  });

  it('a seat a key holds stays with that key', () => {
    expect(seatVerdict('g', key, key, room)).toBe('ok');
    expect(seatVerdict('g', key, 'b'.repeat(87), room)).toBe('taken');
    expect(seatVerdict('g', key, undefined, room)).toBe('taken');
  });

  it('a locked room takes back the phones that were in it, and no new one', () => {
    const shut = { ...room, locked: true };
    expect(seatVerdict('g', key, key, shut)).toBe('ok');
    expect(seatVerdict('g', LEGACY, undefined, shut)).toBe('ok');
    expect(seatVerdict('new', undefined, key, shut)).toBe('locked');
    expect(seatVerdict('new', undefined, undefined, shut)).toBe('locked');
  });
});

describe("the host's key", () => {
  it('has a fingerprint of 16 letters and digits, the same for the same key', async () => {
    const { pub } = await newKeyPair();
    const fp = await fingerprint(pub);
    expect(fp).toMatch(/^[A-HJ-NP-Z2-9]{16}$/);
    expect(await fingerprint(pub)).toBe(fp);
    expect(await fingerprint((await newKeyPair()).pub)).not.toBe(fp);
    expect(cleanFingerprint(fp)).toBe(fp);
  });

  it('shows as a safety code people compare: 12 of them in threes of four', () => {
    expect(safetyCode('ABCDEFGHJKLMNPQR')).toBe('ABCD EFGH JKLM');
  });

  it('takes only a well-formed fingerprint from a link', () => {
    expect(cleanFingerprint('abcdefghjklmnpqr')).toBeNull();
    expect(cleanFingerprint('ABCDEFGHJKLMNPQ0')).toBeNull();
    expect(cleanFingerprint('ABCD')).toBeNull();
    expect(cleanFingerprint(undefined)).toBeNull();
  });
});

describe('a guest choosing the host key', () => {
  const real = 'r'.repeat(87);
  const fake = 'f'.repeat(87);
  const none = { expectFp: null, trusted: null, verified: false, claimed: [] as string[], first: null, heard: false };

  it("with the link's fingerprint: uses the key that matches, ignores any other, whatever the rooms server says", () => {
    const s = { ...none, expectFp: 'REALFP' };
    expect(hostKeyVerdict(s, real, 'REALFP')).toBe('use');
    expect(hostKeyVerdict(s, fake, 'FAKEFP')).toBe('ignore');
    expect(hostKeyVerdict({ ...s, claimed: [real, fake] }, real, 'REALFP')).toBe('use');
  });

  it('with the key from before, vouched for by a link: only that one', () => {
    const s = { ...none, trusted: real, verified: true };
    expect(hostKeyVerdict(s, real, 'x')).toBe('use');
    expect(hostKeyVerdict(s, fake, 'x')).toBe('ignore');
  });

  it("with only the room code: waits on the key the room's claim names (then looks again), and no other", () => {
    const s = { ...none, claimed: [real] };
    expect(hostKeyVerdict(s, real, 'x')).toBe('wait');
    expect(hostKeyVerdict({ ...s, first: real }, real, 'x')).toBe('ignore');
    // Someone answering in the host's place (even if the host's own answer got lost) gets nowhere.
    expect(hostKeyVerdict(s, fake, 'x')).toBe('ignore');
  });

  it('stops when two phones claim the room: two keys, or a key and an older app without one', () => {
    expect(hostKeyVerdict({ ...none, claimed: [real, fake] }, real, 'x')).toBe('two-hosts');
    expect(hostKeyVerdict({ ...none, claimed: ['', fake] }, fake, 'x')).toBe('two-hosts');
  });

  it("with an unchecked key from before: that key while the claim names it, else stop", () => {
    const s = { ...none, trusted: real };
    expect(hostKeyVerdict(s, real, 'x')).toBe('wait');
    expect(hostKeyVerdict({ ...s, claimed: [real] }, real, 'x')).toBe('wait');
    // Someone else's claim came since: the key this phone already had still counts.
    expect(hostKeyVerdict({ ...s, claimed: [real, fake] }, real, 'x')).toBe('wait');
    expect(hostKeyVerdict({ ...s, claimed: [real] }, fake, 'x')).toBe('ignore');
    expect(hostKeyVerdict(s, fake, 'x')).toBe('two-hosts');
    expect(hostKeyVerdict({ ...s, claimed: [fake] }, fake, 'x')).toBe('two-hosts');
  });

  it('with no claim naming a key: waits on the first key, and stops if another one answers', () => {
    expect(hostKeyVerdict(none, real, 'x')).toBe('wait');
    expect(hostKeyVerdict({ ...none, claimed: [''] }, real, 'x')).toBe('wait');
    expect(hostKeyVerdict({ ...none, first: real }, real, 'x')).toBe('ignore');
    expect(hostKeyVerdict({ ...none, first: fake }, real, 'x')).toBe('two-hosts');
  });

  it('takes no key once the host has talked sealed on the link (a late one is someone else)', () => {
    expect(hostKeyVerdict({ ...none, trusted: real, heard: true }, fake, 'x')).toBe('ignore');
    expect(hostKeyVerdict({ ...none, heard: true }, fake, 'x')).toBe('ignore');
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
