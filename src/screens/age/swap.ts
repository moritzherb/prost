// "Not yet": the glass is lifted, its mat comes out from under it and is laid over it. "Go back" is the same way back.
import { sfx } from '../../lib/fx';

/** Steps across, up and above the table, as in tools/age-table/render.py: a card is 6.3 wide. */
type Place = [x: number, y: number, z: number];

/** How much bigger a thing at this height looks: seen from 80 steps above the table. */
const nearer = (z: number) => 80 / (80 - z);

/** Where the picture of a thing goes when the thing is at `at`, in shares of its own size, so it fits every phone. */
export function seen(at: Place, home: Place, wide: number) {
  const [now, k] = [nearer(at[2]), nearer(home[2])];
  const share = 100 / wide / k;
  // The eye is over a point 1.1 below the middle of the table.
  return `translate(${(at[0] * now - home[0] * k) * share}%, ${((home[1] + 1.1) * k - (at[1] + 1.1) * now) * share}%) scale(${now / k})`;
}

/**
 * The same for its shadow. The lamp is up on the left: the higher a thing, the further its shadow falls and the bigger
 * it is. (Less than the real lamp's, which would put the whole face on the card below in the dark.)
 */
function shadow(at: Place, home: Place, wide: number) {
  const fall = ([x, y, z]: Place) => {
    const far = (0.4 * z) / (26 - 0.4 * z);
    return [x + (x + 14) * far, y + (y - 12) * far, 1 + far];
  };
  const [now, own] = [fall(at), fall(home)];
  return `translate(${((now[0] - own[0]) * 100) / wide}%, ${((own[1] - now[1]) * 100) / wide}%) scale(${now[2] / own[2]})`;
}

const share = (t: number, from: number, to: number) => Math.min(1, Math.max(0, (t - from) / (to - from)));
/** Moved by a hand: slow, fast, slow. */
const hand = (t: number, from: number, to: number) => share(t, from, to) ** 2 * (3 - 2 * share(t, from, to));
/** Let down: it is still moving when it lands, and that is what is heard. */
const drop = (t: number, from: number, to: number) => share(t, from, to) ** 1.7;

/** Where the pictures were taken: the glass on its mat. */
const GLASS: Place = [0.1, 2.6, 0.45];
const ON_TOP = 9.65;

/** "Go back", in seconds: the mat lands at LAID, the glass on it at DOWN; at UNDER the mat is clear of the glass. */
const [LIFTED, UNDER, LAID, DOWN, END] = [0.22, 0.42, 0.85, 1.15, 1.25];

function mat(t: number) {
  const out = hand(t, 0, 0.44) - hand(t, 0.4, 0.8);
  // Off the glass, down in front of it, and low over the die and the cards to where the glass will stand.
  const low = hand(t, 0.08, 0.42);
  const z = GLASS[2] + (ON_TOP - GLASS[2] + 1.6 * (1 - drop(0.16 - t, 0, 0.16))) * (1 - low) + 2.6 * low * (1 - drop(t, 0.5, LAID));
  return { at: [GLASS[0] - 1.2 * out, GLASS[1] - 8.1 * out, z] as Place, turn: ` rotate(${-40 * out}deg)` };
}
function glass(t: number) {
  const out = hand(t, LIFTED, 0.6) - hand(t, 0.7, 1.08);
  const z = GLASS[2] + 6.5 * (1 - drop(0.6 - t, 0, 0.6 - LIFTED) - drop(t, 0.72, DOWN));
  return { at: [GLASS[0] + 0.5 * out, GLASS[1] + 4.4 * out, z] as Place, turn: ` rotate(${9 * out}deg)` };
}

const STEPS = Math.round(END * 60);
/** How long each way takes, in ms. */
export const BACK = END * 1000;
export const AWAY = BACK / 1.3;

/** "Go back", for each thing in .gate-bar in its order there. Between two frames everything goes straight on. */
const FRAMES = ((): Keyframe[][] => {
  const times = Array.from({ length: STEPS + 1 }, (_, i) => (i * END) / STEPS);
  // On the mat, the picture of both together takes over: it has what they do to each other's light.
  const both = (t: number) => (t === END ? 1 : share(t, DOWN, END - 0.03));
  const last = (t: number) => (t === END ? 0 : 1);
  return [
    times.map((t) => ({ opacity: 0.46 * (1 - both(t)) })),
    times.map((t) => ({ transform: shadow(mat(t).at, [GLASS[0], GLASS[1], ON_TOP], 16.4) })),
    times.map((t) => ({ transform: shadow(glass(t).at, GLASS, 15) })),
    times.map((t) => ({ transform: seen(mat(t).at, GLASS, 10) + mat(t).turn, opacity: t < UNDER ? 0 : last(t) })),
    times.map((t) => ({ transform: seen(glass(t).at, GLASS, 9) + glass(t).turn, opacity: last(t) })),
    times.map((t) => ({ opacity: both(t) })),
    times.map((t, i) => ({ transform: seen(mat(t).at, GLASS, 10) + mat(t).turn, opacity: times[i - 1] >= UNDER ? 0 : 1 })),
  ];
})();

/** What is heard as this moment (s of "Go back") goes by: on the way back, and on the way there. */
const HEARD: [at: number, back?: () => void, away?: () => void][] = [
  [0.02, undefined, () => sfx.pop()],
  [LIFTED, () => sfx.ice(), () => sfx.glass()],
  [LAID, () => sfx.pop()],
  [DOWN, () => sfx.glass(), () => sfx.ice()],
];

/** Moves the things in .gate-bar; each call turns them round from where they just are. */
export function swapper(bar: HTMLElement) {
  const [dark, ...rest] = [...bar.children] as HTMLElement[];
  const things = [dark, ...([...dark.children] as HTMLElement[]), ...rest];
  let all: Animation[] = [];
  let covered = false;
  let was = END;
  let frame = 0;
  /** Which moment of "Go back" it is. */
  const now = () => {
    if (!all.length) return END;
    const t = Number(all[0].currentTime);
    return covered ? END - (t * END) / AWAY : t / 1000;
  };
  const listen = () => {
    const t = now();
    // The way there meets them last to first.
    for (const [at, back, away] of covered ? [...HEARD].reverse() : HEARD) if (was < at !== t < at) (t > was ? back : away)?.();
    was = t;
    if (all[0].playState === 'running') frame = requestAnimationFrame(listen);
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const a of all) a.cancel();
  };
  return {
    stop,
    to(cover: boolean) {
      const from = now();
      stop();
      covered = cover;
      // Over the die too: the mat passes above it.
      bar.style.zIndex = '1';
      all = things.map((el, i) => {
        const a = el.animate(cover ? [...FRAMES[i]].reverse() : FRAMES[i], { duration: cover ? AWAY : BACK, fill: 'both' });
        a.currentTime = cover ? ((END - from) * AWAY) / END : from * 1000;
        return a;
      });
      was = from;
      listen();
    },
  };
}
