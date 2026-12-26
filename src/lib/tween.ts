/** CSS's cubic-bezier(x1, y1, x2, y2) as a function of the time (0 to 1) to the progress (0 to 1). */
export function bezier(x1: number, y1: number, x2: number, y2: number): (k: number) => number {
  const axis = (a: number, b: number, t: number) => 3 * a * (1 - t) ** 2 * t + 3 * b * (1 - t) * t ** 2 + t ** 3;
  return (k) => {
    if (k <= 0) return 0;
    if (k >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let t = k;
    for (let i = 0; i < 20; i++) {
      const x = axis(x1, x2, t);
      if (Math.abs(x - k) < 1e-4) break;
      if (x < k) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return axis(y1, y2, t);
  };
}

/** A curve for the phone's animator (`css`), and as the function it is. */
interface Curve {
  css: string;
  at: (k: number) => number;
}
const curve = (...p: [number, number, number, number]): Curve => ({ css: `cubic-bezier(${p.join(', ')})`, at: bezier(...p) });

/** The curves the app uses (pop.css): `ease` as CSS has it, the quick-then-settling one, an even way, and a cubic ease-out. */
export const EASE = curve(0.25, 0.1, 0.25, 1);
export const SETTLE = curve(0.2, 0.85, 0.25, 1);
export const EVEN = curve(0, 0, 1, 1);
export const OUT = curve(1 / 3, 1, 2 / 3, 1);
/** One screen pushing the other aside, as on an iPhone; the same on Android (Material's emphasized curve). */
export const PUSH = curve(0.32, 0.72, 0, 1);
export const EMPHASIZED = curve(0.05, 0.7, 0.1, 1);

/**
 * Moves each part from one look to the other in `ms` on the phone's own animator, never frame by
 * frame from a script: an iPhone gives a script 60 frames a second at most, 30 in Low Power Mode,
 * and none while the app is busy building a screen. Give every part its last look as its own style
 * first: the motion lies over it and leaves it behind. `done` runs once at the end.
 *
 * Returns a function that stops it on the way and says how far it got (0 to 1, along the curve).
 */
export function glide(parts: [el: Element, from: Keyframe, to: Keyframe][], ms: number, ease: Curve, done?: () => void): () => number {
  const runs = parts.map(([el, from, to]) => el.animate([from, to], { duration: ms, easing: ease.css }));
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    window.clearTimeout(guard);
    done?.();
  };
  // In case the frames stop (the app in the background): over in any case.
  const guard = window.setTimeout(end, ms + 250);
  if (runs[0]) runs[0].onfinish = end;
  return () => {
    const at = over ? ms : Number(runs[0]?.currentTime ?? 0);
    over = true;
    window.clearTimeout(guard);
    for (const run of runs) run.cancel();
    return ease.at(at / ms);
  };
}

/** How far a picture stands from the eye at its own size (px). */
const DEPTH = 1000;

/**
 * A transform for something `size` times as big (1: its own size), by standing nearer or further off
 * instead of by a scale. An iPhone draws a layer for the scales its animation has and only then moves
 * that drawing: scaled up from an icon's size a picture stayed blurred until it landed, and home,
 * zooming in from far bigger, was drawn that much bigger first (its first frames were gone by then).
 * Depth it leaves out of that sum: the drawing is the one at its own size, from the first frame on.
 */
export const stand = (size: number) => `perspective(${DEPTH}px) translateZ(${DEPTH * (1 - 1 / size)}px)`;
