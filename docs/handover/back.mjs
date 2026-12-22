// The Supabase API as far as the app uses it, on a throwaway PGlite with this branch's real migrations.
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const I = process.cwd();
const { PGlite } = await import(I + '/node_modules/@electric-sql/pglite/dist/index.js');
const setup = /export const SETUP = `([\s\S]*?)`;/.exec(readFileSync(I + '/supabase/tests/pg.ts', 'utf8'))[1];

export async function backend({ skip = [] } = {}) {
  const db = new PGlite();
  await db.exec(setup);
  for (const m of readdirSync(I + '/supabase/migrations').sort()) {
    if (!skip.some((s) => m.startsWith(s))) await db.exec(readFileSync(`${I}/supabase/migrations/${m}`, 'utf8'));
  }
  const types = {};
  const sets = {};
  const fns = await db.query(`select p.proname, p.proretset, p.proargnames n, array(select format_type(t, null) from unnest(p.proargtypes) t) t from pg_proc p where pronamespace = 'public'::regnamespace`);
  for (const r of fns.rows) {
    types[r.proname] = Object.fromEntries((r.n ?? []).slice(0, r.t.length).map((n, i) => [n, r.t[i]]));
    sets[r.proname] = r.proretset;
  }
  const calls = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = () => Math.floor(Date.now() / 1e3) + 36000;
  const session = (id) => ({ access_token: `${b64({ alg: 'none' })}.${b64({ sub: id, exp: exp() })}.x`, token_type: 'bearer', expires_in: 36000, expires_at: exp(), refresh_token: 'r' + id, user: { id, is_anonymous: true, aud: 'authenticated' } });
  let queue = Promise.resolve();
  const route = async (r) => {
    const req = r.request();
    const u = new URL(req.url());
    const json = (status, body) => r.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    if (u.pathname.endsWith('/signup')) {
      const id = randomUUID();
      await db.query(`insert into auth.users (id, is_anonymous, created_at) values ($1, true, now() - interval '30 days')`, [id]);
      return json(200, session(id));
    }
    const tok = (req.headers().authorization ?? '').split('.')[1];
    const me = tok ? JSON.parse(Buffer.from(tok, 'base64url')).sub : null;
    if (u.pathname.endsWith('/user')) return json(200, session(me).user);
    const fn = /\/rpc\/(\w+)$/.exec(u.pathname)?.[1];
    if (!fn) return json(404, { message: 'no' });
    const args = req.postDataJSON() ?? {};
    if (!types[fn]) {
      calls.push({ me, fn, args, error: 'PGRST202' });
      return json(404, { code: 'PGRST202', message: 'no function' });
    }
    const run = async () => {
      try {
        const k = Object.keys(args);
        const v = k.map((x) => (args[x] !== null && typeof args[x] === 'object' && !types[fn][x].endsWith('[]') ? JSON.stringify(args[x]) : args[x]));
        const out = await db.transaction(async (tx) => {
          await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [me ?? '']);
          await tx.exec('set local role authenticated');
          return (await tx.query(`select to_jsonb(x) j from public.${fn}(${k.map((x, i) => `${x} => $${i + 1}::${types[fn][x]}`).join(', ')}) x`, v)).rows.map((z) => z.j);
        });
        const data = sets[fn] ? out : (out[0] ?? null);
        calls.push({ me, fn, args, data });
        return json(200, data);
      } catch (e) {
        calls.push({ me, fn, args, error: e.code, m: e.message });
        return json(400, { code: e.code, message: e.message });
      }
    };
    return (queue = queue.then(run, run));
  };
  return { calls, route, admin: async (s, p) => (await db.query(s, p)).rows };
}
