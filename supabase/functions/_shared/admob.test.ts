import { describe, expect, it } from 'vitest';
import { cachedKeys, derToRaw, handleAdmobSsv, type VerifierKey } from './admob';

/* AdMob server-side verification, with a key made here in place of Google's. */

const TICKET = '0b9c6a3e-1d7f-4c2a-9e51-3f6a8b2c4d10';
const USER = '11111111-1111-4111-8111-111111111111';
const KEY_ID = 3335741209;

const b64url = (b: Uint8Array) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** r||s as DER, the way Google sends it. */
function rawToDer(raw: Uint8Array) {
  const int = (n: Uint8Array) => {
    let i = 0;
    while (i < n.length - 1 && n[i] === 0) i++;
    const v = n.subarray(i);
    const body = v[0] & 0x80 ? [0, ...v] : [...v];
    return [0x02, body.length, ...body];
  };
  const seq = [...int(raw.subarray(0, 32)), ...int(raw.subarray(32))];
  return new Uint8Array([0x30, seq.length, ...seq]);
}

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const other = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const spki = async (k: CryptoKeyPair) => Buffer.from(await crypto.subtle.exportKey('spki', k.publicKey)).toString('base64');
const KEYS: VerifierKey[] = [{ keyId: KEY_ID, base64: await spki(pair) }];

async function callback(fields: Record<string, string>, opts: { key?: CryptoKeyPair; keyId?: number; tamper?: (q: string) => string; decoded?: boolean } = {}) {
  const message = new URLSearchParams(fields).toString().replace(/\+/g, '%20');
  const signed = opts.decoded ? decodeURIComponent(message) : message;
  const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, (opts.key ?? pair).privateKey, new TextEncoder().encode(signed)));
  const q = (opts.tamper ?? ((x) => x))(message);
  return new Request(`https://x.supabase.co/functions/v1/admob-ssv?${q}&signature=${b64url(rawToDer(raw))}&key_id=${opts.keyId ?? KEY_ID}`);
}

const fields = (over: Record<string, string> = {}) => ({
  ad_network: '5450213213286189855', ad_unit: '1234567890', custom_data: TICKET, reward_amount: '1', reward_item: 'coins',
  timestamp: '1765900000000', transaction_id: 'abc123def456', user_id: USER, ...over,
});

function deps(answer: string | Error = 'rewarded', keys = KEYS) {
  const calls: string[][] = [];
  const asked: boolean[] = [];
  return {
    calls,
    asked,
    deps: {
      units: ['1234567890'],
      keys: async (fresh: boolean) => (asked.push(fresh), keys),
      reward: async (...args: string[]) => {
        calls.push(args);
        if (answer instanceof Error) throw answer;
        return answer;
      },
    },
  };
}

describe('admob-ssv', () => {
  it('pays the signed ticket for the signed user and transaction', async () => {
    const d = deps();
    const res = await handleAdmobSsv(await callback(fields()), d.deps);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('rewarded');
    expect(d.calls).toEqual([[TICKET, USER, 'abc123def456']]);
  });

  it('answers 200 to a replay, which the database pays nothing for', async () => {
    const d = deps('duplicate');
    const res = await handleAdmobSsv(await callback(fields()), d.deps);
    expect([res.status, await res.text()]).toEqual([200, 'duplicate']);
  });

  it('refuses a changed ticket, user or amount, and a signature from another key', async () => {
    const d = deps();
    for (const tamper of [
      (q: string) => q.replace(TICKET, '99999999-1d7f-4c2a-9e51-3f6a8b2c4d10'),
      (q: string) => q.replace(USER, '22222222-2222-4222-8222-222222222222'),
      (q: string) => q.replace('reward_amount=1', 'reward_amount=500'),
    ]) {
      expect((await handleAdmobSsv(await callback(fields(), { tamper }), d.deps)).status).toBe(403);
    }
    expect((await handleAdmobSsv(await callback(fields(), { key: other }), d.deps)).status).toBe(403);
    expect(d.calls).toEqual([]);
  });

  it('pays when Google signed the decoded text: a reward name with a space, as its own example verifies it', async () => {
    const d = deps();
    const res = await handleAdmobSsv(await callback(fields({ reward_item: 'Dice Coins' }), { decoded: true }), d.deps);
    expect([res.status, await res.text()]).toEqual([200, 'rewarded']);
    expect(d.calls).toEqual([[TICKET, USER, 'abc123def456']]);
    const tamper = (q: string) => q.replace(USER, '22222222-2222-4222-8222-222222222222');
    expect((await handleAdmobSsv(await callback(fields({ reward_item: 'Dice Coins' }), { decoded: true, tamper }), d.deps)).status).toBe(403);
    expect(d.calls).toHaveLength(1);
  });

  /* Google signs every publisher's callbacks with the same keys, and anyone can enter this address at an ad unit of their own. */
  it("pays nothing for another publisher's ad unit, and nothing at all while no unit is set up", async () => {
    const d = deps();
    const res = await handleAdmobSsv(await callback(fields({ ad_unit: '999' })), d.deps);
    expect([res.status, await res.text()]).toEqual([200, 'ignored']);
    const none = await handleAdmobSsv(await callback(fields()), { ...d.deps, units: [] });
    expect(await none.text()).toBe('ignored');
    expect(d.calls).toEqual([]);
  });

  it('takes no ad unit that a phone wrote into its own ticket text', async () => {
    const d = deps();
    // Signed decoded by Google for unit 999, sent on with the text cut up differently.
    const message = new URLSearchParams(fields({ ad_unit: '999', custom_data: `x&ad_unit=1234567890&custom_data=${TICKET}` })).toString();
    const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(decodeURIComponent(message))));
    const forged = decodeURIComponent(message).replace('&ad_unit=999&custom_data=x', '%26ad_unit%3D999%26custom_data%3Dx');
    const res = await handleAdmobSsv(new Request(`https://x/fn?${forged}&signature=${b64url(rawToDer(raw))}&key_id=${KEY_ID}`), d.deps);
    expect([res.status, await res.text()]).toEqual([200, 'ignored']);
    expect(d.calls).toEqual([]);
  });

  it('asks for fresh keys once for an unknown key id, then refuses', async () => {
    const d = deps();
    expect((await handleAdmobSsv(await callback(fields(), { keyId: 42 }), d.deps)).status).toBe(403);
    expect(d.asked).toEqual([false, true]);
    expect(d.calls).toEqual([]);
  });

  it('refuses an unsigned call, a broken signature and anything but GET', async () => {
    const d = deps();
    expect((await handleAdmobSsv(new Request(`https://x/fn?${new URLSearchParams(fields())}`), d.deps)).status).toBe(400);
    expect((await handleAdmobSsv(new Request(`https://x/fn?${new URLSearchParams(fields())}&signature=AAAA&key_id=${KEY_ID}`), d.deps)).status).toBe(403);
    expect((await handleAdmobSsv(new Request(`https://x/fn?${new URLSearchParams(fields())}&signature=%%%&key_id=${KEY_ID}`), d.deps)).status).toBe(400);
    expect((await handleAdmobSsv(new Request('https://x/fn', { method: 'POST', body: '{}' }), d.deps)).status).toBe(405);
    expect((await handleAdmobSsv(new Request(`https://x/fn?a=${'x'.repeat(5000)}`), d.deps)).status).toBe(414);
    expect(d.calls).toEqual([]);
  });

  it('ignores a signed call without a ticket (the console\'s test) or with a malformed one', async () => {
    const d = deps();
    const { custom_data: _, user_id: __, ...bare } = fields();
    expect(await (await handleAdmobSsv(await callback(bare), d.deps)).text()).toBe('ignored');
    expect(await (await handleAdmobSsv(await callback(fields({ custom_data: "'; drop table x; --" })), d.deps)).text()).toBe('ignored');
    expect(d.calls).toEqual([]);
  });

  it('answers 500 when the database fails, so AdMob may call again', async () => {
    const d = deps(new Error('down'));
    expect((await handleAdmobSsv(await callback(fields()), d.deps)).status).toBe(500);
  });

  it('reads DER signatures with and without leading zero bytes', () => {
    const raw = new Uint8Array(64).map((_, i) => (i === 0 || i === 32 ? 0x80 : i));
    expect(derToRaw(rawToDer(raw))).toEqual(raw);
    const small = new Uint8Array(64).map((_, i) => (i < 3 || (i >= 32 && i < 34) ? 0 : i));
    expect(derToRaw(rawToDer(small))).toEqual(small);
    expect(derToRaw(new Uint8Array([0x30, 2, 1, 1]))).toBeNull();
  });
});

describe('cachedKeys', () => {
  it('keeps Google\'s keys a day and fetches again for an unknown id at most every ten minutes', async () => {
    let fetched = 0;
    const fetcher = (async () => (fetched++, new Response(JSON.stringify({ keys: [{ keyId: 1, pem: 'x', base64: 'AAA' }, { keyId: 'bad' }] })))) as unknown as typeof fetch;
    const keys = cachedKeys(fetcher);
    expect(await keys(false)).toEqual([{ keyId: 1, base64: 'AAA' }]);
    await keys(false);
    await keys(true);
    expect(fetched).toBe(1);
    const eager = cachedKeys(fetcher, 24 * 3600_000, 0);
    await eager(false);
    await eager(true);
    expect(fetched).toBe(3);
  });

  it('keeps the keys that worked when Google answers without any', async () => {
    let body = '{"keys":[{"keyId":1,"base64":"AAA"}]}';
    const keys = cachedKeys((async () => new Response(body)) as unknown as typeof fetch, 24 * 3600_000, 0);
    await keys(false);
    body = '{}';
    expect(await keys(true)).toEqual([{ keyId: 1, base64: 'AAA' }]);
  });
});
