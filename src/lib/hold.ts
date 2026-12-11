import { useSyncExternalStore } from 'react';

/*
 * The app held still: something over the whole app (Shot-o-Clock) has the players' attention, so
 * no game moves on by itself meanwhile. Games whose clocks or automatic steps run on their own
 * read useHeld() and stop while it's true; their state is left exactly as it is, nothing is reset.
 */

let held = false;
const listeners = new Set<() => void>();

export function setHeld(next: boolean) {
  if (next === held) return;
  held = next;
  for (const l of listeners) l();
}

export const isHeld = () => held;

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useHeld() {
  return useSyncExternalStore(subscribe, isHeld, () => false);
}
