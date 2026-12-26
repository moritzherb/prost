import { useEffect, useRef, useState } from 'react';
import { reducedMotion } from './cardFly';
import { buzz, sfx } from './fx';
import { fairIndex } from './random';

/** The chips the light touches before it lands, however many there are: about three seconds. */
const STEPS = 14;

/**
 * Chance picks one of them. The choice is made at once; then a light runs round the chips, slowing
 * down, and lands on it. `lit`: the chip it's on now (null: it isn't running).
 */
export function useRandomPick(ids: readonly string[], onPick: (id: string) => void) {
  const [lit, setLit] = useState<{ id: string; landed: boolean } | null>(null);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const roll = () => {
    const n = ids.length;
    if (lit || !n) return;
    const at = fairIndex(n);
    onPick(ids[at]);
    if (n < 2 || reducedMotion()) return;
    const step = (k: number) => {
      const landed = k === STEPS;
      setLit({ id: ids[(at + n * STEPS - (STEPS - k)) % n], landed });
      if (landed) {
        sfx.tada();
        buzz();
      } else sfx.tick();
      // Quick at first, then slower and slower.
      timer.current = window.setTimeout(() => (landed ? setLit(null) : step(k + 1)), landed ? 900 : 70 + 380 * (k / STEPS) ** 2.2);
    };
    step(1);
  };
  return { lit, roll };
}
