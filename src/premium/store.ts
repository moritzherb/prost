import { useSyncExternalStore } from 'react';
import { grants, isEntitlement, type Entitlement } from './entitlements';

/*
 * What this user owns, in memory only. The store app tells the page on every start (its purchase
 * SDK keeps the offline copy); a browser never owns anything. Never kept in localStorage: anyone
 * can edit that, and a backup would carry it to another phone.
 */

let owned: ReadonlySet<Entitlement> = new Set();
let bought: Entitlement[] = [];
let rewards: Entitlement[] = [];
const listeners = new Set<() => void>();

function publish() {
  owned = new Set([...bought, ...rewards]);
  listeners.forEach((fn) => fn());
}

function set(list: Entitlement[]) {
  bought = list;
  publish();
}

/** Items claimed in a season pass, as the server lists them ({ item }): owned like bought ones. */
export function setRewards(list: unknown) {
  rewards = (Array.isArray(list) ? list : [])
    .map((r) => (r as { item?: unknown } | null)?.item)
    .map((item) => (typeof item === 'string' ? `item:${item}` : null))
    .filter(isEntitlement);
  publish();
}

export const getEntitlements = () => owned;

export const has = (required: Entitlement) => grants(owned, required);

/** The app's `entitlements` message: the full list, replacing the last one. Anything odd is dropped. */
export function applyNative(msg: unknown) {
  const active = (msg as { active?: unknown } | null)?.active;
  set(Array.isArray(active) ? active.filter(isEntitlement) : []);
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
