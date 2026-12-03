import { useSyncExternalStore } from 'react';
import type { FeatureId } from './catalog';

/** Whether the Premium sheet is open, and for which feature (none: opened from Settings). */
export interface PaywallState {
  open: boolean;
  feature?: FeatureId;
}

let state: PaywallState = { open: false };
const listeners = new Set<() => void>();
const set = (next: PaywallState) => {
  state = next;
  listeners.forEach((fn) => fn());
};

export const getPaywall = () => state;
export const openPaywall = (feature?: FeatureId) => set(feature ? { open: true, feature } : { open: true });
export const closePaywall = () => set({ open: false });

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const usePaywall = () => useSyncExternalStore(subscribe, getPaywall, getPaywall);
