import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Two phones of one account against a fake server with the migration's rules (sync_pull, sync_push). */
const fake = vi.hoisted(() => {
  const server = { rows: new Map<string, { value: string | null; rev: number }>(), rev: 0, user: { id: 'acct', is_anonymous: false } as { id: string; is_anonymous: boolean } };
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: server.user } } }) },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (server.user.is_anonymous) return { data: null, error: { code: 'P0003' } };
      if (fn === 'sync_pull') return { data: [...server.rows].filter(([, r]) => r.rev > (args.p_since as number)).map(([key, r]) => ({ key, ...r })), error: null };
      const out = (args.p_changes as { key: string; value: string | null; base: number }[]).map((c) => {
        const cur = server.rows.get(c.key);
        if (cur && cur.rev !== c.base) return { key: c.key, ok: false, rev: cur.rev, value: cur.value };
        if (!cur && c.value === null) return { key: c.key, ok: true, rev: 0 };
        server.rows.set(c.key, { value: c.value, rev: ++server.rev });
        return { key: c.key, ok: true, rev: server.rev };
      });
      return { data: out, error: null };
    },
  };
  return { server, client };
});
vi.mock('./cloud', () => ({
  signedIn: async () => fake.client,
  cloudFail: () => {
    throw new Error('failed');
  },
  CloudError: class extends Error {},
}));

import { accountSyncNow, addCounts, applyPending, COUNTERS, forgetSynced, mergeValues, syncable, syncAfterRestore } from './accountSync';

class Phone implements Storage {
  map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  key = (i: number) => [...this.map.keys()][i] ?? null;
  getItem = (k: string) => this.map.get(k) ?? null;
  setItem = (k: string, v: string) => void this.map.set(k, String(v));
  removeItem = (k: string) => void this.map.delete(k);
  clear = () => this.map.clear();
  json = (k: string) => JSON.parse(this.getItem(k) ?? 'null');
}
const PHONE_ONLY = new Set(['prost:cloud-auth']);
const sync = (p: Phone) => accountSyncNow(PHONE_ONLY, p);
/** Sync, start again (pending put in place), sync again: what a phone has after a round trip. */
const round = async (p: Phone) => {
  await sync(p);
  applyPending(p);
  await sync(p);
};
const stats = (played: Record<string, number>, sips = 0) => JSON.stringify({ played, ranks: {}, lost: {}, sips: { drunk: sips, given: 0 }, v: 2 });

beforeEach(() => {
  fake.server.rows.clear();
  fake.server.rev = 0;
  fake.server.user = { id: 'acct', is_anonymous: false };
  let n = 0;
  vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a.fill(++n) });
});

describe('a phone that stays open', () => {
  it('sends every change, without a new start in between', async () => {
    const a = new Phone();
    a.setItem('prost:settings', '1');
    a.setItem('prost:stats', stats({ war: 1 }));
    await sync(a);
    for (const n of [2, 3]) {
      a.setItem('prost:settings', String(n));
      a.setItem('prost:stats', stats({ war: n }));
      await sync(a);
      expect(fake.server.rows.get('prost:settings')?.value).toBe(String(n));
      expect([...fake.server.rows].filter(([k]) => k.startsWith('prost:stats@')).map(([, r]) => JSON.parse(r.value!).played)).toEqual([{ war: n }]);
    }
  });
});

describe('merge rules', () => {
  it('adds counters number by number, takes the lower best, keeps own fields', () => {
    expect(addCounts({ played: { a: 2 }, sips: { drunk: 1 }, best: 3, last: { id: 'x' }, v: 2 }, { played: { a: 1, b: 4 }, sips: { drunk: 2 }, best: 1, last: { id: 'y' } })).toEqual({
      played: { a: 3, b: 4 },
      sips: { drunk: 3 },
      best: 1,
      last: { id: 'x' },
      v: 2,
    });
    expect(addCounts({ played: { a: 3, b: 4 } }, { played: { a: 1, b: 9 } }, -1)).toEqual({ played: { a: 2, b: 0 } });
  });

  it('merges history as a union in time order, and id lists keeping both phones’ items', () => {
    expect(JSON.parse(mergeValues('prost:history', '[{"g":"a","at":1},{"g":"b","at":3}]', '[{"g":"a","at":1},{"g":"c","at":2}]')!)).toEqual([
      { g: 'a', at: 1 },
      { g: 'c', at: 2 },
      { g: 'b', at: 3 },
    ]);
    expect(JSON.parse(mergeValues('prost:presets', '[{"id":"1","n":"mine"},{"id":"2"}]', '[{"id":"1","n":"server"},{"id":"3"}]')!)).toEqual([{ id: '1', n: 'server' }, { id: '3' }, { id: '2' }]);
    expect(mergeValues('prost:settings', '{"a":1}', '{"a":2}')).toBeNull();
    expect(mergeValues('prost:players', '["Ann"]', '["Ben"]')).toBeNull();
  });

  it('never syncs phone-only keys, its own state, or games in progress', () => {
    for (const k of ['prost:cloud-auth', 'prost:account-sync', 'prost:device', 'prost:room-keys', 'prost:speed:match', 'prost:hose-runter:game', 'prost:ftd:session', 'prost:kc:hosted', 'prost:game-night-active', 'other:x']) expect(syncable(k, PHONE_ONLY)).toBe(false);
    for (const k of ['prost:settings', 'prost:stats', 'prost:presets', 'prost:schweinerei:setup']) expect(syncable(k, PHONE_ONLY)).toBe(true);
  });
});

describe('two phones', () => {
  it('a setting changed on one phone arrives on the other at its next start, not while it runs', async () => {
    const a = new Phone();
    const b = new Phone();
    a.setItem('prost:settings', '{"sound":true}');
    await round(a);
    await sync(b);
    expect(b.getItem('prost:settings')).toBeNull(); // waiting for the next start
    applyPending(b);
    expect(b.getItem('prost:settings')).toBe('{"sound":true}');
    b.setItem('prost:settings', '{"sound":false}');
    await sync(b);
    await round(a);
    expect(a.getItem('prost:settings')).toBe('{"sound":false}');
  });

  it('counts each phone’s games once, however often they sync', async () => {
    const a = new Phone();
    const b = new Phone();
    a.setItem('prost:stats', stats({ trash: 2 }, 3));
    b.setItem('prost:stats', stats({ trash: 1, speed: 1 }));
    for (let i = 0; i < 3; i++) {
      await round(a);
      await round(b);
    }
    await round(a);
    const want = { trash: 3, speed: 1 };
    expect(a.json('prost:stats').played).toEqual(want);
    expect(b.json('prost:stats').played).toEqual(want);
    expect(a.json('prost:stats').sips.drunk).toBe(3);
    // A game played on b after that is added once on a.
    const s = b.json('prost:stats');
    s.played.speed += 1;
    b.setItem('prost:stats', JSON.stringify(s));
    await round(b);
    await round(a);
    await round(a);
    expect(a.json('prost:stats').played).toEqual({ trash: 3, speed: 2 });
    expect([...fake.server.rows.keys()].filter((k) => k.startsWith('prost:stats@'))).toHaveLength(2);
  });

  it('keeps both phones’ presets and history; a key never synced here takes the account’s', async () => {
    const a = new Phone();
    const b = new Phone();
    a.setItem('prost:presets', '[{"id":"a1"}]');
    a.setItem('prost:history', '[{"g":"trash","at":1}]');
    a.setItem('prost:settings', '{"lang":"de"}');
    await round(a);
    b.setItem('prost:presets', '[{"id":"b1"}]');
    b.setItem('prost:history', '[{"g":"speed","at":2}]');
    b.setItem('prost:settings', '{"lang":"en"}');
    await round(b);
    await round(a);
    for (const p of [a, b]) {
      expect(p.json('prost:presets').map((x: { id: string }) => x.id).sort()).toEqual(['a1', 'b1']);
      expect(p.json('prost:history')).toEqual([{ g: 'trash', at: 1 }, { g: 'speed', at: 2 }]);
      expect(p.json('prost:settings')).toEqual({ lang: 'de' });
    }
  });

  it('a deletion on one phone deletes on the other', async () => {
    const a = new Phone();
    const b = new Phone();
    a.setItem('prost:party-board', '{"x":1}');
    await round(a);
    await round(b);
    expect(b.getItem('prost:party-board')).toBe('{"x":1}');
    a.removeItem('prost:party-board');
    await round(a);
    await round(b);
    expect(b.getItem('prost:party-board')).toBeNull();
  });

  it('offline changes wait and go up later', async () => {
    const a = new Phone();
    a.setItem('prost:settings', '1');
    const real = fake.client.rpc;
    fake.client.rpc = async () => ({ data: null, error: { code: 'x', message: 'fetch failed' } });
    await expect(sync(a)).rejects.toThrow();
    fake.client.rpc = real;
    await sync(a);
    expect(fake.server.rows.get('prost:settings')?.value).toBe('1');
  });

  it('a guest does nothing here (the backup code stays its way)', async () => {
    fake.server.user = { id: 'guest', is_anonymous: true };
    const a = new Phone();
    a.setItem('prost:settings', '1');
    expect(await sync(a)).toBe(false);
    expect(fake.server.rows.size).toBe(0);
  });

  it('a backup from a syncing phone, restored on a new one, does not count that phone’s games twice', async () => {
    const a = new Phone();
    a.setItem('prost:stats', stats({ trash: 5 }));
    await round(a);
    // The backup carries a's total, not its phone-only keys.
    const b = new Phone();
    b.setItem('prost:stats', a.getItem('prost:stats')!);
    syncAfterRestore(b);
    await round(b);
    await round(b);
    expect(b.json('prost:stats').played).toEqual({ trash: 5 });
    await round(a);
    expect(a.json('prost:stats').played).toEqual({ trash: 5 });
  });

  it('a guest’s backup restored and then synced keeps its counts as this phone’s own', async () => {
    const b = new Phone();
    b.setItem('prost:stats', stats({ war: 2 }));
    syncAfterRestore(b);
    await round(b);
    await round(b);
    expect(b.json('prost:stats').played).toEqual({ war: 2 });
    expect([...fake.server.rows.keys()].filter((k) => k.startsWith('prost:stats@'))).toHaveLength(1);
  });

  it('signing in to another account keeps only this phone’s own counts', async () => {
    const a = new Phone();
    const b = new Phone();
    a.setItem('prost:stats', stats({ trash: 1 }));
    b.setItem('prost:stats', stats({ speed: 4 }));
    await round(a);
    await round(b);
    await round(a);
    expect(a.json('prost:stats').played).toEqual({ trash: 1, speed: 4 });
    fake.server.rows.clear();
    fake.server.user = { id: 'other', is_anonymous: false };
    await round(a);
    expect(a.json('prost:stats').played).toEqual({ trash: 1, speed: 0 });
    expect(COUNTERS).toContain('prost:stats');
  });
});

describe('what two phones do to each other’s lists', () => {
  const ids = (p: Phone, k: string) => (p.json(k) as { id: string }[]).map((x) => x.id).sort();

  it('something deleted on one phone stays deleted once the other phone has started again', async () => {
    const a = new Phone();
    const b = new Phone();
    a.setItem('prost:players', '[{"id":"ann"},{"id":"ben"}]');
    a.setItem('prost:history', '[{"g":"trash","at":1}]');
    await round(a);
    await round(b);
    a.setItem('prost:players', '[{"id":"ann"}]');
    a.setItem('prost:history', '[]');
    await round(a);
    await round(b);
    await round(a);
    for (const p of [a, b]) {
      expect(ids(p, 'prost:players')).toEqual(['ann']);
      expect(p.json('prost:history')).toEqual([]);
    }
  });

  it('what both phones added since the last sync is kept, whoever sends last', async () => {
    const a = new Phone();
    const b = new Phone();
    a.setItem('prost:party-boards', '[{"id":"old"}]');
    await round(a);
    await round(b);
    a.setItem('prost:party-boards', '[{"id":"old"},{"id":"a1"}]');
    b.setItem('prost:party-boards', '[{"id":"old"},{"id":"b1"}]');
    await sync(a);
    await round(b);
    await round(a);
    for (const p of [a, b]) expect(ids(p, 'prost:party-boards')).toEqual(['a1', 'b1', 'old']);
  });

  it('presets as the app stores them (premium/presets.ts) and the free old boards are kept from both phones', async () => {
    const a = new Phone();
    const b = new Phone();
    a.setItem('prost:presets', '{"v":1,"items":[{"id":"a1"}]}');
    b.setItem('prost:presets', '{"v":1,"items":[{"id":"b1"}]}');
    a.setItem('prost:party-legacy', '{"v":2,"boards":["a"],"drafts":[]}');
    b.setItem('prost:party-legacy', '{"v":2,"boards":["b"],"drafts":["d"]}');
    await round(a);
    await round(b);
    await round(a);
    for (const p of [a, b]) {
      expect(p.json('prost:presets').items.map((x: { id: string }) => x.id).sort()).toEqual(['a1', 'b1']);
      expect(p.json('prost:party-legacy')).toEqual({ v: 2, boards: ['a', 'b'], drafts: ['d'] });
    }
  });
});

describe('when something goes wrong on the phone', () => {
  it('a full storage at the start never counts the other phone’s games twice', async () => {
    const a = new Phone();
    const b = new Phone();
    a.setItem('prost:stats', stats({ trash: 5 }));
    a.setItem('prost:party-boards', '[{"id":"big"}]');
    b.setItem('prost:stats', stats({ trash: 1 }));
    await round(a);
    await sync(b);
    const put = b.setItem;
    b.setItem = (k, v) => {
      if (k === 'prost:party-boards') throw new Error('QuotaExceededError');
      put(k, v);
    };
    // main.tsx starts the app whatever happens here.
    for (let i = 0; i < 3; i++)
      try {
        applyPending(b);
      } catch {
        /* the next start tries again */
      }
    expect(b.json('prost:stats').played).toEqual({ trash: 6 });
    // Room again: what waited comes in.
    b.setItem = put;
    applyPending(b);
    expect(b.json('prost:party-boards')).toEqual([{ id: 'big' }]);
    expect(b.json('prost:stats').played).toEqual({ trash: 6 });
  });

  it('damaged sync notes start over without counting anything twice', async () => {
    const a = new Phone();
    const b = new Phone();
    a.setItem('prost:stats', stats({ trash: 5 }));
    b.setItem('prost:stats', stats({ trash: 1 }));
    await round(a);
    await round(b);
    await round(a);
    b.setItem('prost:account-sync', '{"user":"ac');
    for (let i = 0; i < 2; i++) await round(b);
    await round(a);
    for (const p of [a, b]) expect(p.json('prost:stats').played).toEqual({ trash: 6 });
  });

  it('after "Delete my data" the next sync sends everything again, only this phone’s own counts', async () => {
    const a = new Phone();
    const b = new Phone();
    a.setItem('prost:stats', stats({ trash: 5 }));
    a.setItem('prost:settings', '{"lang":"de"}');
    b.setItem('prost:stats', stats({ trash: 1 }));
    await round(a);
    await round(b);
    await round(a);
    fake.server.rows.clear(); // delete_my_data
    forgetSynced(a);
    await round(a);
    expect(fake.server.rows.get('prost:settings')?.value).toBe('{"lang":"de"}');
    expect([...fake.server.rows].filter(([k]) => k.startsWith('prost:stats@')).map(([, r]) => JSON.parse(r.value!).played)).toEqual([{ trash: 5 }]);
  });
});
