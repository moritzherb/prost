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
 *   - each message also binds the direction, the room code and the guest's id (additional data),
 *     so a message can't be replayed the other way, into another room or to another guest.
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

/** What a sealed message is bound to: its direction, the room and the guest it's between. */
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
  if (offered === undefined) return bound ? 'reject' : 'legacy';
  if (!isPublicKey(offered)) return 'reject';
  return bound && bound !== offered ? 'reject' : 'prove';
}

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
