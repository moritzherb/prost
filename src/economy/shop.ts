import { load, save } from '../lib/storage';
import { CloudError, cloudFail, cloudOn, keptUser, signedIn } from '../net/cloud';
import { lastAnswer } from '../net/last';
import { addShopItem, setShopItems } from '../premium/store';

/*
 * The Store's looks (docs/PHASE5_ECONOMY.md, supabase/migrations/20261225000000_shop.sql): looks
 * bought with Dice Coins. The server keeps the prices and what each user owns; the app names the
 * item to buy and shows what the server answers.
 */

export interface ShopItem {
  id: string;
  /** The price category (frame, card_back, full_theme, ...). */
  category: string;
  price: number;
}
export interface Catalog {
  items: ShopItem[];
  prices: Record<string, number>;
}
export interface Bought {
  item: string;
  /** False: it was owned already (a retry or another phone), nothing was charged now. */
  fresh: boolean;
  balance: number;
}

// Set once something was bought: a guest's app asks for the items on start only then.
const BOUGHT = 'shop-bought';

const ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const price = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null);

export function cleanCatalog(raw: unknown): Catalog | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.items)) return null;
  const items = r.items.flatMap((x) => {
    const i = (x ?? {}) as Record<string, unknown>;
    const p = price(i.price);
    return typeof i.id === 'string' && ID.test(i.id) && typeof i.category === 'string' && p ? [{ id: i.id, category: i.category, price: p }] : [];
  });
  const prices: Record<string, number> = {};
  for (const [k, v] of Object.entries(r.prices && typeof r.prices === 'object' ? r.prices : {})) {
    const p = price(v);
    if (p) prices[k] = p;
  }
  return { items, prices };
}

export const lastCatalog = lastAnswer<Catalog>();
export async function fetchCatalog(): Promise<Catalog> {
  const { data, error } = await (await signedIn()).rpc('shop_catalog');
  if (error) cloudFail(error);
  const c = cleanCatalog(data);
  if (!c) throw new CloudError('failed');
  return lastCatalog.set(c);
}

/** What this user bought, as the server lists it, added to what's owned. */
export async function fetchShopItems() {
  const { data, error } = await (await signedIn()).rpc('shop_mine');
  if (error) cloudFail(error);
  setShopItems(data);
}

/** Buys one item. Not enough coins: CloudError 'coins'; gone from the shop: 'not-found'. */
export async function buyItem(id: string): Promise<Bought> {
  const { data, error } = await (await signedIn()).rpc('shop_buy', { p_item: id });
  if (error) {
    if (error.code === 'P0004') throw new CloudError('coins');
    if (error.code === 'P0002') throw new CloudError('not-found');
    cloudFail(error);
  }
  save(BOUGHT, true);
  // It's paid: a list that doesn't load now must not read as a purchase that failed.
  await fetchShopItems().catch(() => addShopItem(id));
  const r = (data ?? {}) as Record<string, unknown>;
  return { item: id, fresh: r.new === true, balance: typeof r.balance === 'number' ? r.balance : 0 };
}

/** Started with the app: items bought earlier are owned again. An account may have bought them on another phone. */
export function loadShopItems() {
  if (!cloudOn || !(load<unknown>(BOUGHT, false) === true || keptUser()?.is_anonymous === false)) return;
  // shortcut: started without a connection, what was bought is locked until there is one; keep the list on the phone once the owner agrees to that (premium/store.ts says why it isn't)
  void fetchShopItems().catch(() => window.addEventListener('online', loadShopItems, { once: true }));
}

/** The server forgot this user's data (Delete my data): so does this phone. */
export function forgetShop() {
  setShopItems([]);
  save(BOUGHT, false);
}
