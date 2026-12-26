import { useSyncExternalStore } from 'react';
import type { FeatureId } from './catalog';

/** What the sheet can be opened for: a Premium feature, or the No Ads purchase on its own. */
export type PaywallFor = FeatureId | 'no_ads';

/** Whether the Premium sheet is open, and for which feature (none: opened from Settings). */
export interface PaywallState {
  open: boolean;
  feature?: PaywallFor;
}

let state: PaywallState = { open: false };
const listeners = new Set<() => void>();
const set = (next: PaywallState) => {
  state = next;
  listeners.forEach((fn) => fn());
};

export const getPaywall = () => state;
export const openPaywall = (feature?: PaywallFor) => set(feature ? { open: true, feature } : { open: true });
export const closePaywall = () => set({ open: false });

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const usePaywall = () => useSyncExternalStore(subscribe, getPaywall, getPaywall);
