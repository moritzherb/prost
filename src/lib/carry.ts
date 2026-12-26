import { reducedMotion } from './cardFly';
import { bezier } from './tween';

/** What a part looks like somewhere on its way (only transform and opacity: the animator can do these alone). */
type Look = { transform?: string; opacity?: number };
/** A stop on the way: when (ms), where, and the curve from there to the next one. */
type Stop = [ms: number, at: number, curve?: [number, number, number, number]];

/** How long a new way goes on just as the one before (ms): an iPhone shows it this much late, and by then both are at the same place. */
const SAME = 35;
/** The same for letting go, where it is later still (three to four pictures on the owner's iPhone). */
const SAME_RELEASE = 60;
/** How far ahead a finger's way is drawn, then running out (ms). The next touch comes well before. */
const AHEAD = 70;
const RUN_OUT = 60;
/** No touch for this long: the finger stands still. */
const STILL = 60;

export interface Carry {
  /** The finger has it here now (`going`: how fast, a ms, where it has only just taken hold). */
  follow(at: number, going?: number): void;
  /** Let go: it goes on as fast as it was to `at` (in `most` ms from standing still) and rests there; then `done`. */
  rest(at: number, done?: () => void, most?: number): void;
  /** Here at once. */
  put(at: number): void;
  /** Where it is now. */
  at(): number;
}

/**
 * Something a finger moves, drawn by the phone's own animator. Moved by a script, touch by touch, an
 * iPhone draws it 60 times a second at most, 30 when it saves power or gets warm, and it stands still
 * for three or four pictures as the finger lets go. So each touch hands over a way instead of a
 * place: on from where it is, as fast as the finger goes, a little further than the finger is. The
 * animator draws that at the screen's own rate, and the next touch only bends it.
 *
 * `look` says what the parts look like with it at a place (px, pages, whatever is counted in).
 */
export function carry(look: (at: number) => [HTMLElement | null, Look][]): Carry {
  let way: Stop[] = [[0, 0]];
  let runs: Animation[] = [];
  let born = 0;
  let trail: [t: number, at: number][] = [];
  let timer = 0;

  /** Where the way is `ms` from now. */
  const where = (ms = 0) => {
    const t = performance.now() - born + ms;
    const i = way.findIndex(([end]) => end > t);
    if (i < 1) return way[i < 0 ? way.length - 1 : 0][1];
    const [[t0, a, curve], [t1, b]] = [way[i - 1], way[i]];
    const k = (t - t0) / (t1 - t0);
    return a + (b - a) * (curve ? bezier(...curve)(k) : k);
  };
  /** How fast the finger goes: over its last touches, 0 once it stands still. */
  const speed = () => {
    const [t1, x1] = trail[0] ?? [0, 0];
    const [t2, x2] = trail[trail.length - 1] ?? [0, 0];
    return t2 - t1 < 8 || performance.now() - t2 > STILL ? 0 : (x2 - x1) / (t2 - t1);
  };
  const go = (next: Stop[]) => {
    window.clearTimeout(timer);
    const before = runs;
    const ms = next[next.length - 1][0];
    const looks = next.map(([, at]) => look(at));
    way = next;
    born = performance.now();
    runs = looks[0].flatMap(([el], part) => {
      if (!el) return [];
      const { transform, opacity } = looks[looks.length - 1][part][1];
      if (transform !== undefined) el.style.transform = transform;
      if (opacity !== undefined) el.style.opacity = String(opacity);
      if (!ms) return [];
      const run = el.animate(next.map(([t, , curve], i) => ({ ...looks[i][part][1], offset: t / ms, easing: curve ? `cubic-bezier(${curve.join(', ')})` : 'linear' })), { duration: ms, fill: 'backwards' });
      // Counted from now, not from when the phone gets round to it: later, it would start further back than it is.
      // Its clock may stand a few ms before that: until then the start shows (`fill`), not the end.
      run.startTime = born;
      return run;
    });
    for (const run of before) run.cancel();
  };

  return {
    follow(at, going = 0) {
      const now = performance.now();
      trail = [...trail.filter(([t]) => now - t < 80), [now, at]];
      const v = speed() || going;
      const to = at + v * (SAME + AHEAD);
      go([[0, where()], [SAME, where(SAME)], [SAME + AHEAD, to, [1 / 3, 2 / 3, 2 / 3, 1]], [SAME + AHEAD + RUN_OUT, to + (v * RUN_OUT) / 2]]);
      timer = window.setTimeout(() => go([[0, where()], [SAME, where(SAME), [0.25, 0.1, 0.25, 1]], [SAME + 200, at]]), STILL);
    },
    rest(at, done, most = 420) {
      const v = speed();
      trail = [];
      // There already (the panel beside every page that is turned): nothing to draw.
      if (!v && !done && where() === at) return go([[0, at]]);
      const same = v ? SAME_RELEASE : 16;
      const from = where(same);
      // As fast at first as the finger was: a quick one is there sooner.
      const ms = reducedMotion() ? 1 : Math.min(most, Math.max(240, (3.3 * (at - from)) / v || most));
      const slope = at === from ? 0 : (v * ms) / (at - from);
      go([[0, where()], [same, from, [0.3, Math.min(1, Math.max(0, 0.3 * slope)), 0.3, 1]], [same + ms, at]]);
      if (done) timer = window.setTimeout(done, same + ms);
    },
    put(at) {
      trail = [];
      go([[0, at]]);
    },
    at: () => where(),
  };
}
