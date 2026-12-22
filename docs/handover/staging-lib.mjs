import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
const { createClient } = createRequire(process.cwd() + '/')('@supabase/supabase-js');
const [url, key] = readFileSync(process.env.W + '/stg.env', 'utf8').trim().split('\n').map((l) => l.replace(/^[^=]*=/, ''));
export const REF = new URL(url).host.split('.')[0];
if (REF !== 'ogbcrkazhvsjiiuxuiay') throw new Error('not staging: ' + REF);
export const URL_ = url, KEY = key;
const F = process.env.W + '/state.json';
export const state = existsSync(F) ? JSON.parse(readFileSync(F)) : { guests: {} };
export const save = () => writeFileSync(F, JSON.stringify(state, null, 1), { mode: 0o600 });
export async function guest(n) {
  // Same options as src/net/cloud.ts, with the sign-in kept in a file in place of localStorage.
  const g = (state.guests[n] ??= { store: {} });
  const storage = { getItem: (k) => g.store[k] ?? null, setItem: (k, v) => { g.store[k] = v; save(); }, removeItem: (k) => { delete g.store[k]; save(); } };
  const sb = createClient(url, key, { auth: { storageKey: 'prost:cloud-auth', storage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false } });
  let { data } = await sb.auth.getSession();
  if (!data.session) { const r = await sb.auth.signInAnonymously(); if (r.error) throw r.error; ({ data } = await sb.auth.getSession()); }
  g.id = data.session.user.id; save();
  return { sb, id: g.id, rpc: async (f, a) => { const { data, error } = await sb.rpc(f, a); return error ? { err: error.code + ' ' + error.message } : { data }; } };
}
export const t = (name, ok, detail) => { const l = `${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : '  ' + JSON.stringify(detail)}`; console.log(l); appendFileSync(process.env.W + '/results.txt', l + '\n'); };
export const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
