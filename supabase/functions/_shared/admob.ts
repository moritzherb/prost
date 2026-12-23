/*
 * AdMob server-side verification (SSV) for rewarded ads: AdMob calls the admob-ssv function with a
 * GET whose query string Google signed (ECDSA P-256, SHA-256). Only a callback whose signature
 * checks out against Google's published keys reaches public.ad_reward, which pays the ticket once.
 * https://developers.google.com/admob/android/ssv
 *
 * The app sets custom_data to the ticket id from public.ad_ticket and user_id to the backend user
 * id. Both are signed by Google with the rest, so neither can be changed on the way.
 */

/** Google's verifier keys: https://www.gstatic.com/admob/reward/verifier-keys.json */
export const KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';

export interface VerifierKey {
  keyId: number;
  /** The public key as base64 SPKI DER. */
  base64: string;
}

export interface AdmobDeps {
  /** Our rewarded ad units (the number after the slash). Google signs every publisher's callbacks with the same keys, so any other unit pays nothing. */
  units: string[];
  /** Google's keys; `fresh` asks past any cache (a key id this side doesn't know yet). */
  keys: (fresh: boolean) => Promise<VerifierKey[]>;
  /** public.ad_reward(ticket, user, transaction): 'rewarded', 'duplicate', 'unknown', 'mismatch', 'expired', 'limit', 'unverified' */
  reward: (ticket: string, user: string, transaction: string) => Promise<string>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRANSACTION = /^[A-Za-z0-9._:-]{1,128}$/;
const MAX_URL = 4096;

const reply = (status: number, body: string) => new Response(body, { status, headers: { 'content-type': 'text/plain' } });

const fromBase64 = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

/** A DER ECDSA signature (SEQUENCE of two INTEGERs) as the 64-byte r||s WebCrypto verifies. */
export function derToRaw(der: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (der.length < 8 || der[0] !== 0x30 || der[1] !== der.length - 2) return null;
  const out = new Uint8Array(64);
  let i = 2;
  for (const at of [0, 32]) {
    if (der[i] !== 0x02) return null;
    const len = der[i + 1];
    let n = der.subarray(i + 2, i + 2 + len);
    if (n.length !== len || len === 0) return null;
    while (n.length > 32 && n[0] === 0) n = n.subarray(1);
    if (n.length > 32) return null;
    out.set(n, at + 32 - n.length);
    i += 2 + len;
  }
  return i === der.length ? out : null;
}

async function verify(key: VerifierKey, message: string, signature: Uint8Array) {
  const raw = derToRaw(signature);
  if (!raw) return false;
  const k = await crypto.subtle.importKey('spki', fromBase64(key.base64), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, raw, new TextEncoder().encode(message));
}

export async function handleAdmobSsv(req: Request, deps: AdmobDeps): Promise<Response> {
  if (req.method !== 'GET') return reply(405, 'GET only');
  if (req.url.length > MAX_URL) return reply(414, 'too long');
  const url = new URL(req.url);
  const query = url.search.slice(1);
  // Google signs everything before "&signature=" (signature and key_id come last).
  const cut = query.indexOf('&signature=');
  const params = url.searchParams;
  const signature = params.get('signature');
  const keyId = Number(params.get('key_id'));
  if (cut < 0 || !signature || !Number.isSafeInteger(keyId)) return reply(400, 'unsigned');
  const message = query.slice(0, cut);
  let sig: Uint8Array;
  let decoded: string;
  try {
    sig = fromBase64(signature);
    decoded = decodeURIComponent(message);
  } catch {
    return reply(400, 'bad signature');
  }
  let key = (await deps.keys(false)).find((k) => k.keyId === keyId);
  if (!key) key = (await deps.keys(true)).find((k) => k.keyId === keyId);
  // Google's own example checks the decoded text; the two differ once a reward's name has a space.
  let text: string | undefined;
  for (const t of new Set([message, decoded])) if (!text && key && (await verify(key, t, sig).catch(() => false))) text = t;
  if (!text) return reply(403, 'signature does not verify');

  // Signed by Google from here. Read the fields from the very text that was signed: ad_unit comes
  // before anything a phone can fill in, so the first one is Google's.
  const signed = new URLSearchParams(text);
  const ticket = signed.get('custom_data') ?? '';
  const user = signed.get('user_id') ?? '';
  const transaction = signed.get('transaction_id') ?? '';
  // AdMob's "verify callback" test in the console, or an ad started without a ticket: nothing to pay.
  if (!UUID.test(ticket) || !UUID.test(user) || !TRANSACTION.test(transaction)) return reply(200, 'ignored');
  if (!deps.units.includes(signed.get('ad_unit') ?? '')) return reply(200, 'ignored');
  try {
    return reply(200, await deps.reward(ticket.toLowerCase(), user.toLowerCase(), transaction));
  } catch {
    // The database failed: AdMob may call again, and the ticket still pays only once.
    return reply(500, 'try again');
  }
}

/**
 * Google's keys, cached for a day (the documented advice) and fetched again for an unknown key id,
 * but not more than once in `minMs`: made-up key ids can't make this hammer Google.
 */
export function cachedKeys(fetcher: typeof fetch = fetch, ttlMs = 24 * 3600_000, minMs = 10 * 60_000) {
  let cache: { at: number; keys: VerifierKey[] } | null = null;
  return async (fresh: boolean): Promise<VerifierKey[]> => {
    const age = cache ? Date.now() - cache.at : Infinity;
    if (cache && (age < minMs || (!fresh && age < ttlMs))) return cache.keys;
    const res = await fetcher(KEYS_URL);
    if (!res.ok) return cache?.keys ?? [];
    const body = (await res.json()) as { keys?: unknown };
    const keys = (Array.isArray(body.keys) ? body.keys : []).flatMap((k) => {
      const v = k as Record<string, unknown>;
      return typeof v.keyId === 'number' && typeof v.base64 === 'string' ? [{ keyId: v.keyId, base64: v.base64 }] : [];
    });
    // An answer without keys is no answer: keep what worked.
    if (!keys.length) return cache?.keys ?? [];
    cache = { at: Date.now(), keys };
    return keys;
  };
}
