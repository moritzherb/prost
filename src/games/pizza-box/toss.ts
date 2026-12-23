// How the coin flies: thrown from the player's hand it always comes down in the box, hops, knocks
// against its walls, sometimes rolls a curve on its edge, and wobbles flat. The whole throw is
// worked out the moment the coin is let go; the screen then only plays it (PizzaBox.tsx).
//
// Lengths are in widths of the box's floor (0..1 both ways, y down, z up), times in seconds.
import type { Point } from './logic';

/** The coin's radius, and how close to a wall its middle can get. */
export const COIN_R = 0.065;
export const LOW = COIN_R + 0.02;
export const HIGH = 1 - LOW;

/** One picture of the throw. The coin turns as rotateZ(heading) rotateX(tilt) rotateZ(spin), in degrees; tilt 0 and 180 lie flat. */
export interface Frame extends Point {
  z: number;
  heading: number;
  tilt: number;
  spin: number;
}

export interface Toss {
  /** One every STEP. */
  frames: Frame[];
  /** When the coin touches something (ms), and how hard (0 to 1). */
  knocks: { at: number; force: number }[];
  ms: number;
  /** Where it lies in the end, always in the box. */
  to: Point;
}

export const STEP = 1 / 60;
const GRAVITY = 10;
/** The slowest throw still hops this fast (nobody lays the coin down on a spot of their choice), the fastest one counts as this. */
const SLOWEST = 0.9;
const FASTEST = 4.2;
const DEG = 180 / Math.PI;

const inside = (n: number) => Math.min(HIGH, Math.max(LOW, n));

export function toss(from: Point, v: Point, rnd: () => number = Math.random): Toss {
  const frames: Frame[] = [];
  const knocks: Toss['knocks'] = [];
  const thrown = Math.hypot(v.x, v.y);
  let speed = Math.min(FASTEST, Math.max(SLOWEST, thrown));
  let dir = thrown > 0.2 ? Math.atan2(v.y, v.x) : rnd() * 2 * Math.PI;
  const at: Frame = { x: from.x, y: from.y, z: 0.16, heading: dir * DEG + 90, tilt: 0, spin: -dir * DEG - 90 };
  const shoot = () => frames.push({ ...at });
  const knock = (force: number) => knocks.push({ at: frames.length * STEP * 1000, force });
  shoot();

  // Through the air. Too far or beside the box: it comes down at the wall on that side instead, and
  // what speed it has left carries it against the wall and back.
  const air = 0.42 + 0.07 * speed;
  const down = { x: inside(from.x + Math.cos(dir) * speed * 0.55 * air), y: inside(from.y + Math.sin(dir) * speed * 0.55 * air) };
  const rolls = speed > 1.3 && rnd() < 0.5;
  const lift = (GRAVITY * air * air) / 2 - at.z;
  const start = { ...at };
  // Whole turns, and a little more: it never lands quite flat.
  let goal = 360 * (1 + Math.round(speed / 1.6)) + 20 + rnd() * 25;
  const n1 = Math.round(air / STEP);
  for (let i = 1; i <= n1; i++) {
    const k = i / n1;
    at.x = start.x + (down.x - start.x) * k;
    at.y = start.y + (down.y - start.y) * k;
    at.z = Math.max(0, start.z + lift * k - (GRAVITY * air * air * k * k) / 2);
    at.tilt = goal * k;
    shoot();
  }
  knock(1);

  // One step along the floor; off a wall like a ball off a cushion.
  const slide = () => {
    let vx = Math.cos(dir) * speed;
    let vy = Math.sin(dir) * speed;
    const x = at.x + vx * STEP;
    const y = at.y + vy * STEP;
    const hitX = x < LOW || x > HIGH;
    const hitY = y < LOW || y > HIGH;
    if (hitX || hitY) {
      knock(Math.min(1, speed * 0.6));
      if (hitX) vx = -vx;
      if (hitY) vy = -vy;
      dir = Math.atan2(vy, vx);
      speed *= 0.62;
    }
    at.x = inside(x);
    at.y = inside(y);
  };
  /** The coin's axis follows where it is going, a little late: it can't turn on the spot. */
  const face = (deg: number) => {
    const by = ((((deg - at.heading) % 360) + 540) % 360) - 180;
    at.heading += by * 0.28;
  };

  // Hops, each lower and slower. Card swallows most of a bounce.
  dir += (rnd() - 0.5) * 0.7;
  speed *= 0.34 + rnd() * 0.14;
  let up = 1.35 + rnd() * 0.5;
  while (up > 0.45) {
    const n = Math.max(4, Math.round((2 * up) / GRAVITY / STEP));
    const last = up * 0.42 <= 0.45;
    const base = at.tilt;
    const flat = Math.round(base / 180) * 180;
    goal = flat + 180 + (last ? (rolls ? 76 : 30) : 18 + rnd() * 20);
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      slide();
      at.z = Math.max(0, up * STEP * i - (GRAVITY * (STEP * i) ** 2) / 2);
      at.tilt = base + (goal - base) * k;
      if (rolls) face(dir * DEG);
      shoot();
    }
    knock(up * 0.4);
    speed *= 0.8;
    up *= 0.42;
  }

  // On its edge: a curve that tightens as it slows.
  if (rolls) {
    const side = rnd() < 0.5 ? -1 : 1;
    speed = Math.max(speed, 0.55);
    const s0 = speed;
    while (speed > 0.16) {
      dir += side * (0.8 + 4.2 * (1 - speed / s0)) * STEP;
      slide();
      speed -= 0.62 * STEP;
      face(dir * DEG);
      at.spin += side * ((speed * STEP) / COIN_R) * DEG;
      shoot();
    }
  }

  // It falls over and wobbles flat, faster and faster and lower and lower, as a coin does.
  const flat = Math.floor(at.tilt / 180) * 180;
  const lean = at.tilt - flat;
  const whole = { heading: at.heading, spin: at.spin };
  const n = Math.round((rolls ? 0.85 : 0.65) / STEP);
  for (let i = 1; i <= n; i++) {
    const k = i / n;
    slide();
    speed = Math.max(0, speed - 1.5 * STEP);
    const round = 360 * (0.9 * k + 2.6 * k * k);
    at.heading = whole.heading + round;
    at.spin = whole.spin - round;
    at.tilt = flat + lean * (1 - k) ** (rolls ? 3.2 : 1.7);
    if (i === Math.round(n * 0.35) || i === Math.round(n * 0.6)) knock(0.15);
    shoot();
  }
  return { frames, knocks, ms: (frames.length - 1) * STEP * 1000, to: { x: at.x, y: at.y } };
}
