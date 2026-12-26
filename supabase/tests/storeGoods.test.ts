import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GAMES } from '../../src/games/registry';
import { FEATURES, modesId } from '../../src/premium/catalog';
import { COSMETICS, shopId } from '../../src/premium/cosmetics';
import { database, helpers, migration, rollback } from './pg';

/* supabase/migrations/20270112000000_store_goods.sql: everything in the Store is for sale for Dice. */

const FILE = '20270112000000_store_goods.sql';

let db: PGlite;
let h: ReturnType<typeof helpers>;
type Item = { id: string; category: string; price: number };
const catalog = async () => (await h.one<{ items: Item[] }>(await h.user(), 'select public.shop_catalog()')).items;
const give = (who: string, n: number) => h.admin(`select private.coin_post($1, $2, 'day', $3)`, [who, `day:gift-${who}`, n]);
const share = (who: string, game: string) => h.one<string>(who, `select public.share_content($1, 'challenge', 1, 'Mine', '{"a": 1}'::jsonb)`, [game]);

beforeAll(async () => {
  db = await database();
  h = helpers(db);
}, 60_000);
afterAll(() => db.close());

/** The app's games with Premium modes and how many each has (what the server checks itself is not sold for Dice). */
const packs = () => {
  const n = new Map<string, number>();
  for (const f of Object.values(FEATURES)) if (!f.cloud && GAMES.some((g) => g.id === f.area)) n.set(f.area, (n.get(f.area) ?? 0) + 1);
  return n;
};

describe('what is for sale', () => {
  it('is every look the app has that isn’t free, and the modes of every game that has some: no more, no less', async () => {
    const app = [...COSMETICS.filter((c) => c.requires != null).map(shopId), ...[...packs().keys()].map(modesId)];
    expect((await catalog()).map((i) => i.id).sort()).toEqual(app.sort());
  });

  it('costs what was approved for its category; modes cost more the more there are, always more than any one look', async () => {
    const items = await catalog();
    const price = (id: string) => items.find((i) => i.id === id)!.price;
    expect([price('card-back.gold'), price('table.felt'), price('fantasy.dark'), price('ttt.neon'), price('dice.ruby')]).toEqual([300, 700, 800, 1000, 500]);
    for (const [game, n] of packs()) expect([game, price(modesId(game))]).toEqual([game, n === 1 ? 1000 : n === 2 ? 2000 : 3000]);
    expect(Math.max(...items.filter((i) => !i.id.startsWith('modes.')).map((i) => i.price))).toBeLessThanOrEqual(1000);
  });
});

describe('buying modes', () => {
  it('charges once and lets the owner share for that game only; without them sharing stays Premium', async () => {
    const me = await h.user();
    await give(me, 3100);
    expect(await h.fails(share(me, 'number-flip'))).toBe('42501');
    expect(await h.one(me, `select public.shop_buy('modes.number-flip')`)).toEqual({ item: 'modes.number-flip', new: true, price: 3000, balance: 100 });
    expect(await h.one(me, `select public.shop_buy('modes.number-flip')`)).toMatchObject({ new: false, balance: 100 });
    expect(await share(me, 'number-flip')).toMatch(/^[A-Z2-9]{6}$/);
    expect(await h.fails(share(me, 'kings-cup'))).toBe('42501');
    expect(await h.fails(share(await h.user(), 'number-flip'))).toBe('42501');
  });

  it('refuses with too few Dice', async () => {
    const me = await h.user();
    await give(me, 999);
    expect(await h.fails(h.one(me, `select public.shop_buy('modes.klatschen')`))).toBe('P0004');
  });
});

describe('the rollback', () => {
  const state = async (x: ReturnType<typeof helpers>) => [await x.defs(['public.share_content', 'public.shop_buy']), await x.admin('select * from private.shop_prices order by category'), await x.admin('select id from private.shop_items order by id')];

  it('brings back exactly what was there, and the migration goes on again', async () => {
    const one = await database(FILE);
    const x = helpers(one);
    const before = await state(x);
    await one.exec(migration(FILE));
    const after = await state(x);
    await one.exec(rollback(FILE));
    expect(await state(x)).toEqual(before);
    await one.exec(migration(FILE));
    expect(await state(x)).toEqual(after);
    await one.close();
  }, 60_000);

  it('refuses once something was bought, and leaves everything as it is', async () => {
    const one = await database();
    const x = helpers(one);
    const me = await x.user();
    await x.admin(`select private.coin_post($1, 'day:gift', 'day', 300)`, [me]);
    await x.one(me, `select public.shop_buy('card-back.gold')`);
    const before = await state(x);
    expect(await x.fails(one.exec(rollback(FILE)))).toBe('55000');
    await one.exec('rollback');
    expect(await state(x)).toEqual(before);
    await one.close();
  }, 60_000);
});
