/*
 * Sign in with Apple, when an account is deleted: Apple wants the app to let go of the user's Apple
 * account too (App Store Review Guideline 5.1.1(v), Apple TN3194). Nothing of Apple's is stored for
 * that. The iPhone app asks Apple once more while deleting and sends the one-time code it gets;
 * here the code becomes a token (POST /auth/token) and that token is revoked (POST /auth/revoke).
 * https://developer.apple.com/documentation/signinwithapplerestapi/revoke-tokens
 */

export interface AppleKey {
  teamId: string;
  keyId: string;
  /** The .p8 file's text (PKCS #8 PEM). */
  privateKey: string;
  /** The app's bundle id: the client the code was made for. */
  clientId: string;
}

const HOST = 'https://appleid.apple.com';
const TIMEOUT_MS = 10_000;

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encode = (o: unknown) => base64url(new TextEncoder().encode(JSON.stringify(o)));

/** What we show Apple instead of a password: a short-lived token signed with our key. */
export async function clientSecret(k: AppleKey, now = Date.now()) {
  // A secret pasted on one line keeps its line breaks as "\n".
  const der = Uint8Array.from(atob(k.privateKey.replace(/-----[^-]+-----|\\n|\s/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const iat = Math.floor(now / 1000);
  const body = `${encode({ alg: 'ES256', kid: k.keyId })}.${encode({ iss: k.teamId, iat, exp: iat + 300, aud: HOST, sub: k.clientId })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body));
  return `${body}.${base64url(new Uint8Array(signature))}`;
}

/**
 * Turn the code into a token and revoke it. `subject`: the Apple user id of the account being
 * deleted; a code from another Apple account is left alone. Throws when Apple refuses or is down.
 */
export async function revokeApple(code: string, subject: string, key: AppleKey, ask: typeof fetch = fetch) {
  const post = async (path: string, fields: Record<string, string>) => {
    const res = await ask(HOST + path, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: key.clientId, client_secret: secret, ...fields }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`apple ${path} ${res.status}`);
    return res;
  };
  const secret = await clientSecret(key);
  const got = (await (await post('/auth/token', { grant_type: 'authorization_code', code })).json()) as { refresh_token?: string; id_token?: string };
  // Straight from Apple over TLS, so its signature needs no second check.
  const claims = JSON.parse(atob((got.id_token ?? '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { sub?: string };
  if (claims.sub !== subject || !got.refresh_token) throw new Error('apple: another account');
  await post('/auth/revoke', { token: got.refresh_token, token_type_hint: 'refresh_token' });
}
