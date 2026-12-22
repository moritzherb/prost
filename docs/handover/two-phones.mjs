// Two phones (two browser contexts) play Speed in a room; the sessions go to the real SQL on PGlite.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { backend } from './back.mjs';
const require = createRequire(import.meta.url);
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const { attach } = require('./broker.cjs');
const [lang = 'en', port = '5301', skip = ''] = process.argv.slice(2);
const T = { en: { host: 'Host a room', join: /^Join/, code: /Room code\n(\w+)/, again: 'Play again' }, de: { host: 'Raum eröffnen', join: /beitreten/i, code: /Raumcode\n(\w+)/, again: 'Nochmal spielen' } }[lang];
let bad = 0;
const t = (n, ok, x) => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${lang}${skip ? ' no-codes' : ''}: ${n}${ok || x === undefined ? '' : ' ' + JSON.stringify(x)}`); };
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const root = join(process.env.W, 'web');
const srv = createServer(async (q, r) => { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p === '/') p = '/index.html'; try { const b = await readFile(join(root, p)); r.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(+port);
const back = await backend({ skip: skip ? [skip] : [] });
const b = await chromium.launch(); const errors = [];
const mk = async (name) => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: lang === 'de' ? 'de-DE' : 'en-US', serviceWorkers: 'block' });
  await attach(ctx); await ctx.route('http://fake.supabase.test/**', back.route);
  await ctx.addInitScript((n) => { localStorage.setItem('prost:age-ok', '1'); if (!localStorage.getItem('prost:me')) localStorage.setItem('prost:me', JSON.stringify({ clientId: 'id-' + n, name: n, avatar: '🦊', color: '#ff8a3d' })); }, name);
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errors.push(name + ' ' + e.message)); return p;
};
await back.admin(`update private.challenge_rules set enabled = true`); await back.admin(`update private.challenges set active = (metric = 'room')`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const url = `http://localhost:${port}/`;
const h = await mk('Ana'), g = await mk('Ben');
await h.goto(url + '#/room'); await wait(800); await h.getByRole('button', { name: T.host }).click(); await wait(2500);
const code = (await h.locator('main').innerText()).match(T.code)?.[1];
await g.goto(url + '#/join/' + code); await wait(900); await g.getByRole('button', { name: T.join }).first().click(); await wait(4000);
await h.locator('.online-game').filter({ hasText: /^\W*Speed/ }).first().click(); await wait(2500);
t('nothing shared while the host still sets up', !back.calls.some((c) => c.args.p_room === true), back.calls);
await h.locator('.sticky-action button').first().click(); await wait(4500);
const S = async () => (await back.admin(`select s.id, s.room, s.started_at is not null begun, s.finished_at is not null done, s.abandoned, (select count(*)::int from private.session_seats x where x.session = s.id) seats from private.game_sessions s order by opened_at`));
const first = (await S()).filter((s) => s.room);
t('one room session with two seats, started', first.length === 1 && first[0].seats === 2 && first[0].begun, await S());
const step = (p) => p.evaluate(() => {
  const rank = (el) => { const x = (el?.querySelector('.pcard-corner')?.textContent || '').trim(); return ({ A: 1, J: 11, Q: 12, K: 13, B: 11, D: 12 })[x] ?? (+x || 0); };
  if (document.querySelector('.end-actions')) return 'over';
  const ready = document.querySelector('.sp-ready button'); if (ready) return ready.click(), 'ready';
  if (document.querySelector('.sp-locked')) return 'locked';
  const hand = [...document.querySelectorAll('.sp-mine .sp-card')]; const tops = [...document.querySelectorAll('.sp-mid-pile')].map((x) => rank(x.querySelector('.sp-mid-card.top')));
  if (document.querySelector('.sp-mine .sp-card.extra')) return 'play' + (hand.length - 1);
  const fits = (a, c) => a && c && (Math.abs(a - c) === 1 || (a === 1 && c === 13) || (a === 13 && c === 1));
  const i = hand.findIndex((c) => tops.some((x) => fits(rank(c), x)));
  return i >= 0 ? 'play' + i : document.querySelector('.sp-pile:not(.empty)') && hand.length < 5 ? 'draw' : 'stuck';
}).catch(() => 'err');
const act = async (p) => { const s = await step(p); if (s.startsWith('play')) await p.locator('.sp-mine .sp-card').nth(+s.slice(4)).click({ timeout: 800 }).catch(() => {}); if (s === 'draw') await p.locator('.sp-pile').click({ timeout: 800 }).catch(() => {}); return s; };
const play = async (reloads) => {
  let n = 0;
  for (const t0 = Date.now(); Date.now() - t0 < 110e3; ) {
    const a = await act(h), c = await act(g);
    if (a === 'over' && c === 'over') return true;
    if (a.startsWith('play') || c.startsWith('play')) n++;
    if (reloads && n === 6) { n++; await g.reload(); await wait(5000); }
    if (reloads && n === 12) { n++; await h.reload(); await wait(6000); }
    await wait(Math.min(250, 60 + n));
  }
  return false;
};
// The game takes long enough to count only on a real clock: the start is moved back instead.
const age = () => back.admin(`update private.game_sessions set started_at = started_at - interval '10 minutes' where room and finished_at is null and not abandoned`).then(() => back.admin(`update private.session_seats set joined_at = joined_at - interval '10 minutes' where finished_at is null`));
await age();
const L = { en: { goal: 'Finish 1 room game', week: 'Finish 5 room games', open: '0 of 1', done: '1 of 1', w: '1 of 5', claimed: 'Claimed' }, de: { goal: 'Beende 1 Raumspiel', week: 'Beende 5 Raumspiele', open: '0 von 1', done: '1 von 1', w: '1 von 5', claimed: 'Abgeholt' } }[lang];
const over = await play(false); t('the game ended on both phones', over); await wait(3000);
const row = (p, x) => p.locator('.hub-row, button, li').filter({ hasText: x }).last();
const paid = () => back.admin(`select owner, source, amount from private.coin_ledger where kind = 'challenge'`);
// The host alone has reported: take the guest's game away for a moment.
const [{ owner: ga }] = await back.admin(`select st.account owner from private.session_seats st join private.game_sessions gs on gs.id = st.session where gs.room and st.account <> gs.host`);
await back.admin(`update private.session_seats set account = '00000000-0000-4000-8000-0000000000aa' where account = $1`, [ga]);
await h.goto(url + '#/hub/coins'); await wait(2500);
let txt = await h.locator('body').innerText();
t('while the other player has not finished: 0 of 1, in this language', txt.includes(L.goal) && txt.includes(L.open), txt.slice(0, 900));
await back.admin(`update private.session_seats set account = $1 where account = '00000000-0000-4000-8000-0000000000aa'`, [ga]);
for (const [n, p] of [['host', h], ['guest', g]]) {
  await p.goto(url + '#/'); await wait(700); await p.goto(url + '#/hub/coins'); await wait(2500);
  txt = await p.locator('body').innerText();
  t(`${n}: 1 of 1 today and 1 of 5 this week`, txt.includes(L.done) && txt.includes(L.w) && txt.includes(L.week), txt.slice(0, 900));
  await p.screenshot({ path: join(process.env.W, `chal-${lang}-${n}-before.png`) });
  const btn = p.getByRole('button').filter({ hasText: L.goal }).first();
  await btn.dblclick(); await wait(2500);
  txt = await p.locator('body').innerText();
  t(`${n}: claimed with a double tap, shown as claimed`, txt.includes(L.claimed), txt.slice(0, 900));
  await p.screenshot({ path: join(process.env.W, `chal-${lang}-${n}-after.png`) });
}
const rows = await paid(); t('15 each, once', rows.length === 2 && rows.every((r) => r.amount === 15) && rows[0].owner !== rows[1].owner, rows);
const uneven = await back.admin(`select owner from private.coin_wallets w where balance <> (select coalesce(sum(amount), 0) from private.coin_ledger l where l.owner = w.owner)`); t('wallets equal their ledgers', !uneven.length, uneven);
const lost = await back.admin(`select st.winner, st.account from private.session_seats st join private.game_sessions gs on gs.id = st.session where gs.room`);
t('both named the same winner, stored as an account', lost[0].winner && lost[0].winner === lost[1].winner && lost.some((s) => s.account === lost[0].winner), lost);
t('no page errors, no refused calls', !errors.length && back.calls.every((c) => !c.error), { errors, bad: back.calls.filter((c) => c.error).map((c) => [c.fn, c.error, c.m]) });
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
