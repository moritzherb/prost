import { useSyncExternalStore } from 'react';
import { grants, isEntitlement, type Entitlement } from './entitlements';

/*
 * What this user owns, in memory only. The store app tells the page on every start (its purchase
 * SDK keeps the offline copy); a browser never owns anything. Never kept in localStorage: anyone
 * can edit that, and a backup would carry it to another phone.
 */

let owned: ReadonlySet<Entitlement> = new Set();
let bought: Entitlement[] = [];
/** Premium for testing (tester.ts): beside what the store app reports, which it does on every start. */
let testing: Entitlement[] = [];
let rewards: Entitlement[] = [];
let shopItems: Entitlement[] = [];
const listeners = new Set<() => void>();

function publish() {
  owned = new Set([...testing, ...bought, ...rewards, ...shopItems]);
  listeners.forEach((fn) => fn());
}

function set(list: Entitlement[]) {
  bought = list;
  publish();
}

/** Rewards claimed in a season pass, as the server lists them ({ season, item }): season items, never `item:`. */
export function setRewards(list: unknown) {
  rewards = (Array.isArray(list) ? list : [])
    .map((r) => r as { season?: unknown; item?: unknown } | null)
    .map((r) => (typeof r?.season === 'string' && typeof r.item === 'string' ? `season_item:${r.season}:${r.item}` : null))
    .filter(isEntitlement);
  publish();
}

/** Looks bought in the Prost Shop, as the server lists them (item ids): owned as shop_item:<id>. */
export function setShopItems(list: unknown) {
  shopItems = (Array.isArray(list) ? list : []).map((id) => (typeof id === 'string' ? `shop_item:${id}` : null)).filter(isEntitlement);
  publish();
}

/** One look just bought, while the server's list can't be read. */
export function addShopItem(id: string) {
  shopItems = [...shopItems, `shop_item:${id}`];
  publish();
}

// Owned only through the server, never because the store app says so.
const serverOnly = (e: Entitlement) => e.startsWith('season_item:') || e.startsWith('shop_item:');

export const getEntitlements = () => owned;

export const has = (required: Entitlement) => grants(owned, required);

/** The app's `entitlements` message: the full list, replacing the last one. Anything odd is dropped. */
export function applyNative(msg: unknown) {
  const active = (msg as { active?: unknown } | null)?.active;
  // Season and shop items come only from the server, never from the store app.
  set(Array.isArray(active) ? active.filter(isEntitlement).filter((e) => !serverOnly(e)) : []);
}

/** TEMPORARY: see tester.ts, the only one to call this. */
export function setTesting(on: boolean) {
  testing = on ? ['premium'] : [];
  publish();
}

/** Pretend to own things while developing. Production builds can't: Vite sets DEV false there. */
export function setDevEntitlements(list: Entitlement[], dev: boolean = import.meta.env.DEV) {
  if (!dev) throw new Error('dev only');
  set(list.filter(isEntitlement));
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** Hear every change of what's owned; returns the way to stop. */
export const onEntitlements = subscribe;

export const useEntitlements = () => useSyncExternalStore(subscribe, getEntitlements, getEntitlements);
