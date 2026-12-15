/*
 * Sealed game messages between the host and one guest.
 *
 * Room messages travel through shared servers (relay.ts). Someone in the room, or anyone who learns
 * a phone's inbox, could read them there. So everything a game sends between the host and a guest
 * is encrypted for that one guest:
 *
 *   - every phone keeps one ECDH key pair (P-256) in its own storage;
 *   - the guest sends its public key with its hello, the host sends its own with the lobby;
 *   - both derive the same AES-GCM key from the pair (HKDF), and nobody else can;
 *   - each message also binds the direction, the room code and the guest's public key (additional
 *     data), so a message can't be replayed the other way, into another room or to another guest.
 *   - nothing that names a member goes in the clear before the guest has proven its key: the first
 *     hello carries the key only, the profile comes sealed.
 *
 * A phone is only taken as a member once it has proven it holds that member's key (a sealed proof
 * message), and a member id stays bound to the first key it proved: see `admit`.
 */
import { load, save } from '../lib/storage';

const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;
const INFO = new TextEncoder().encode('prost-room-seal-v1');

export interface Sealed {
  iv: string;
  ct: string;
}

const b64 = (bytes: ArrayBuffer | Uint8Array) => {
  const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const x of a) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64 = (text: string) => {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

/** A public key as sent in a hello or lobby: the raw P-256 point (65 bytes), base64url. */
export const isPublicKey = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{87}$/.test(s);
const isSealed = (x: unknown): x is Sealed => {
  const b = x as Sealed;
  return typeof x === 'object' && x !== null && typeof b.iv === 'string' && b.iv.length === 16 && typeof b.ct === 'string' && b.ct.length < 2_000_000;
};

export interface KeyPair {
  pub: string;
  priv: CryptoKey;
}

/** A new key pair (the private half stays exportable so it can be kept in this phone's storage). */
export async function newKeyPair(): Promise<{ pub: string; priv: CryptoKey; jwk: JsonWebKey }> {
  const k = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
  const pub = b64(await crypto.subtle.exportKey('raw', k.publicKey));
  return { pub, priv: k.privateKey, jwk: await crypto.subtle.exportKey('jwk', k.privateKey) };
}

let mine: Promise<KeyPair | null> | null = null;

/** This phone's key pair, made once and kept. Null where the browser has no Web Crypto. */
export function myKeyPair(): Promise<KeyPair | null> {
  if (!crypto?.subtle) return Promise.resolve(null);
  return (mine ??= (async () => {
    const saved = load<{ pub: string; jwk: JsonWebKey } | null>('room-key', null);
    if (saved && isPublicKey(saved.pub)) {
      try {
        return { pub: saved.pub, priv: await crypto.subtle.importKey('jwk', saved.jwk, CURVE, false, ['deriveBits']) };
      } catch {
        /* damaged: make a new one */
      }
    }
    const k = await newKeyPair();
    save('room-key', { pub: k.pub, jwk: k.jwk });
    return { pub: k.pub, priv: k.priv };
  })().catch(() => null));
}

/** The key two phones share: my private key and their public key. */
export async function pairKey(priv: CryptoKey, theirPub: string): Promise<CryptoKey> {
  const pub = await crypto.subtle.importKey('raw', unb64(theirPub), CURVE, false, []);
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256);
  const base = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: INFO }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** What a sealed message is bound to: its direction, the room and the guest's public key. */
export const sealContext = (dir: 'to-guest' | 'to-host', room: string, guest: string) => `${dir}|${room}|${guest}`;

export async function seal(key: CryptoKey, data: unknown, context: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(context) }, key, new TextEncoder().encode(JSON.stringify(data)));
  return { iv: b64(iv), ct: b64(ct) };
}

/** The message, or undefined if it isn't one sealed with this key for this context. */
export async function unseal(key: CryptoKey, box: unknown, context: string): Promise<unknown> {
  if (!isSealed(box)) return undefined;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: new TextEncoder().encode(context) }, key, unb64(box.ct));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    return undefined;
  }
}

/**
 * The host's answer to a hello: `bound` is the key this member id proved before (in this room),
 * `offered` the key the hello carries.
 *  - 'prove': let it prove it holds the key (a sealed proof); only then it is that member.
 *  - 'legacy': an app from before sealing, for an id that never used a key: plain messages.
 *  - 'reject': another key, or none, for an id bound to a key (someone else using that id).
 */
export function admit(bound: string | undefined, offered: unknown): 'prove' | 'legacy' | 'reject' {
  if (offered === undefined) return !bound || bound === LEGACY ? 'legacy' : 'reject';
  if (!isPublicKey(offered)) return 'reject';
  // An old app's seat may move to a key (the app was updated): anyone could take it in the clear anyway.
  return bound && bound !== LEGACY && bound !== offered ? 'reject' : 'prove';
}

/** Bound to no key: this id came into the room from an old app (see admit). */
export const LEGACY = '-';

/**
 * The host: may a link be the member with this id? Never the host's own id; never a seat another key
 * holds ('taken'); in a locked room only an id that was in before.
 */
export function seatVerdict(id: string, bound: string | undefined, offered: string | undefined, room: { hostId: string | undefined; locked: boolean }): 'ok' | 'host' | 'taken' | 'locked' {
  if (id === room.hostId) return 'host';
  if (admit(bound, offered) === 'reject') return 'taken';
  return !bound && room.locked ? 'locked' : 'ok';
}

/**
 * A guest, on a key that answered its 'hi' as the host's: use it, wait (nothing vouches for it yet:
 * see whether another key answers too), ignore it, or stop because two phones answer as the host.
 * `expectFp`: the fingerprint in the join link; `trusted`: the host's key from before on this phone
 * (`verified`: a link's fingerprint vouched for it); `claimed`: the keys the room's claim on the
 * rooms server has named (relay.ts; '' for a claim without one); `first`: the key already waited
 * on; `heard`: the host has sent something sealed on this link, so its answer came long ago.
 *
 * Anyone on the rooms server can answer in the host's place, and even make the host's own answer
 * get lost. The claim is harder: only the host keeps putting it up, and it puts it back at once when
 * someone else replaces it, so a second key shows there. Only the fingerprint from the host's own
 * screen (QR code or link) rules out a rooms server that lies about everything.
 */
export function hostKeyVerdict(
  s: { expectFp: string | null; trusted: string | null; verified: boolean; claimed: string[]; first: string | null; heard: boolean },
  key: string,
  fp: string,
): 'use' | 'wait' | 'ignore' | 'two-hosts' {
  if (s.heard) return 'ignore';
  // Vouched for by the host's screen: that key, and any other is someone else's (it changes nothing).
  if (s.expectFp) return fp === s.expectFp ? 'use' : 'ignore';
  if (s.trusted && s.verified) return key === s.trusted ? 'use' : 'ignore';
  // Nothing vouches for it: a key that fits is waited on a moment (the claim may still change), then looked at again.
  if (s.first !== null && s.first === key) return 'ignore';
  if (s.trusted) {
    // The key from before, while the claim still names it (even if someone else's claim came since).
    if (key === s.trusted && (!s.claimed.length || s.claimed.includes(key))) return 'wait';
    // Another key while the claim names the one from before: someone else's. Otherwise the host's key changed, or two phones answer.
    return s.claimed.includes(s.trusted) ? 'ignore' : 'two-hosts';
  }
  // Two phones claim this room (two keys, or one claim without a key from an older app).
  if (s.claimed.length > 1) return 'two-hosts';
  const named = s.claimed[0] || null;
  if (named) return key === named ? 'wait' : 'ignore';
  // No claim with a key seen (yet): trust the first answer, unless another key answers too.
  return s.first === null ? 'wait' : 'two-hosts';
}

const FP_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // as room codes: no 0/O or 1/I mix-ups
/** A public key's fingerprint: SHA-256 of its raw bytes, the first 80 bits as 16 letters and digits. */
export async function fingerprint(pub: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', unb64(pub)));
  let bits = 0;
  let acc = 0;
  let out = '';
  for (const byte of h) {
    acc = (acc << 8) | byte;
    bits += 8;
    while (bits >= 5 && out.length < 16) {
      out += FP_LETTERS[(acc >> (bits - 5)) & 31];
      bits -= 5;
    }
    if (out.length >= 16) break;
  }
  return out;
}
/** A fingerprint as people compare it on two screens: the first 12 letters, in threes of four. */
export const safetyCode = (fp: string) => fp.slice(0, 12).replace(/(.{4})(?=.)/g, '$1 ');
/** A fingerprint as it can come in a join link (anything else: none). */
export const cleanFingerprint = (s: unknown) => (typeof s === 'string' && /^[A-HJ-NP-Z2-9]{16}$/.test(s) ? s : null);

/**
 * Runs async steps one after another (seal or unseal, then send or deliver), so messages keep the
 * order they were sent in.
 */
export function inOrder() {
  let last: Promise<unknown> = Promise.resolve();
  return (step: () => Promise<void>) => {
    last = last.then(step, step).catch(() => undefined);
    return last;
  };
}
