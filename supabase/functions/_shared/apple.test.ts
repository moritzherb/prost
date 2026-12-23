import { generateKeyPairSync, createPublicKey, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { clientSecret, revokeApple, type AppleKey } from './apple';

const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const key: AppleKey = { teamId: 'TEAM123456', keyId: 'KEY1234567', privateKey: pem, clientId: 'com.example.app' };
const part = (jwt: string, i: number) => JSON.parse(Buffer.from(jwt.split('.')[i], 'base64url').toString());
const idToken = (sub: string) => `x.${Buffer.from(JSON.stringify({ sub, name: 'Jörg' })).toString('base64url')}.y`;

/** Apple, as its documentation describes it. */
const apple = (token: { status?: number; body?: unknown }, revoke = 200) => {
  const asked: { url: string; fields: Record<string, string> }[] = [];
  const ask = (async (url: string, init: RequestInit) => {
    asked.push({ url, fields: Object.fromEntries(new URLSearchParams(String(init.body))) });
    return url.endsWith('/auth/token') ? new Response(JSON.stringify(token.body ?? {}), { status: token.status ?? 200 }) : new Response(null, { status: revoke });
  }) as unknown as typeof fetch;
  return { asked, ask };
};

describe('Apple revocation', () => {
  it('signs a short-lived secret as Apple asks, also from a key pasted on one line', async () => {
    const at = Date.UTC(2027, 0, 8);
    for (const privateKey of [pem, pem.replace(/\n/g, '\\n')]) {
      const jwt = await clientSecret({ ...key, privateKey }, at);
      expect(part(jwt, 0)).toEqual({ alg: 'ES256', kid: 'KEY1234567' });
      expect(part(jwt, 1)).toEqual({ iss: 'TEAM123456', iat: at / 1000, exp: at / 1000 + 300, aud: 'https://appleid.apple.com', sub: 'com.example.app' });
      const [h, b, s] = jwt.split('.');
      expect(verify('sha256', Buffer.from(`${h}.${b}`), { key: createPublicKey(pair.privateKey), dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'))).toBe(true);
    }
  });

  it('swaps the code for a token and revokes that token', async () => {
    const a = apple({ body: { refresh_token: 'r1', id_token: idToken('001.a') } });
    await revokeApple('one-time', '001.a', key, a.ask);
    expect(a.asked.map((x) => x.url)).toEqual(['https://appleid.apple.com/auth/token', 'https://appleid.apple.com/auth/revoke']);
    expect(a.asked[0].fields).toMatchObject({ client_id: 'com.example.app', grant_type: 'authorization_code', code: 'one-time' });
    expect(a.asked[1].fields).toMatchObject({ client_id: 'com.example.app', token: 'r1', token_type_hint: 'refresh_token' });
  });

  it.each([
    ['another Apple account', { body: { refresh_token: 'r1', id_token: idToken('002.b') } }, 200, 1],
    ['a used code', { status: 400, body: { error: 'invalid_grant' } }, 200, 1],
    ['an answer without tokens', { body: {} }, 200, 1],
    ['a refused revocation', { body: { refresh_token: 'r1', id_token: idToken('001.a') } }, 400, 2],
  ])('fails, for the app to tell the user, on %s', async (_why, token, revoke, asked) => {
    const a = apple(token, revoke);
    await expect(revokeApple('one-time', '001.a', key, a.ask)).rejects.toThrow();
    expect(a.asked).toHaveLength(asked);
  });
});
