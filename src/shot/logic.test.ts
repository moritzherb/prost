import { describe, expect, it } from 'vitest';
import { cleanRange, cleanState, close, DEFAULT_RANGE, disable, enable, initial, MAX_MINUTES, MIN_MINUTES, nextDue, pickColor, rescope, resumeAfter, SHOT_COLORS, tick } from './logic';

const MIN = 60_000;
let n = 0;
const id = () => `e${++n}`;

describe('range', () => {
  it('keeps a sensible range and the default for nonsense', () => {
    expect(cleanRange({ min: 3, max: 8 })).toEqual({ min: 3, max: 8 });
    expect(cleanRange(null)).toEqual(DEFAULT_RANGE);
    expect(cleanRange({ min: 'x', max: undefined })).toEqual(DEFAULT_RANGE);
  });
  it('puts the shorter first and clamps to the limits', () => {
    expect(cleanRange({ min: 10, max: 4 })).toEqual({ min: 4, max: 10 });
    expect(cleanRange({ min: -5, max: 999 })).toEqual({ min: MIN_MINUTES, max: MAX_MINUTES });
    expect(cleanRange({ min: 2.4, max: 5.6 })).toEqual({ min: 2, max: 6 });
  });
  it('never allows one fixed length', () => {
    expect(cleanRange({ min: 5, max: 5 })).toEqual({ min: 5, max: 6 });
    expect(cleanRange({ min: MAX_MINUTES, max: MAX_MINUTES })).toEqual({ min: MAX_MINUTES - 1, max: MAX_MINUTES });
  });
  it('schedules in minutes, between the shortest and the longest', () => {
    const now = 1_000_000;
    expect(nextDue(now, { min: 3, max: 8 }, () => 0)).toBe(now + 3 * MIN);
    expect(nextDue(now, { min: 3, max: 8 }, () => 0.999999)).toBeLessThanOrEqual(now + 8 * MIN);
    expect(nextDue(now, { min: 3, max: 8 }, () => 0.5)).toBe(now + 5.5 * MIN);
  });
  it('spreads the times out (not every few seconds, not on a fixed beat)', () => {
    const times = Array.from({ length: 200 }, () => nextDue(0, DEFAULT_RANGE, Math.random));
    expect(Math.min(...times)).toBeGreaterThanOrEqual(3 * MIN);
    expect(Math.max(...times)).toBeLessThanOrEqual(8 * MIN);
    expect(new Set(times).size).toBeGreaterThan(150);
  });
});

describe('colours', () => {
  it('are told apart by name, and never the same twice in a row', () => {
    expect(new Set(SHOT_COLORS.map((c) => c.name)).size).toBe(SHOT_COLORS.length);
    let last = pickColor(null, Math.random);
    for (let i = 0; i < 300; i++) {
      const next = pickColor(last, Math.random);
      expect(next).not.toBe(last);
      last = next;
    }
  });
  it('can come up as any colour', () => {
    const seen = new Set(Array.from({ length: 500 }, () => pickColor(null, Math.random)));
    expect(seen.size).toBe(SHOT_COLORS.length);
  });
});

describe('the schedule', () => {
  const on = (now = 0) => enable(initial('app'), { min: 3, max: 8 }, now, () => 0.5);

  it('is off until enabled, then waits a few minutes', () => {
    expect(initial('app').on).toBe(false);
    const s = on(1000);
    expect(s.on).toBe(true);
    expect(s.due).toBe(1000 + 5.5 * MIN);
    expect(s.event).toBeNull();
  });
  it('enabling again with the same range keeps the time set', () => {
    const s = on();
    expect(enable(s, { min: 3, max: 8 }, 99_999, () => 0)).toBe(s);
  });
  it('a new range sets a new time', () => {
    const s = on();
    const t = enable(s, { min: 10, max: 20 }, 0, () => 0);
    expect(t.due).toBe(10 * MIN);
  });
  it('fires once the time has come, not before', () => {
    const s = on();
    expect(tick(s, s.due! - 1, Math.random, id)).toBe(s);
    const fired = tick(s, s.due!, Math.random, id);
    expect(fired.event).not.toBeNull();
    expect(fired.due).toBeNull();
    expect(fired.event!.at).toBe(s.due);
  });
  it('fires late (the phone was locked) as soon as it looks again', () => {
    const s = on();
    const fired = tick(s, s.due! + 30 * MIN, Math.random, id);
    expect(fired.event?.at).toBe(s.due);
  });
  it('never fires twice, nor changes the colour of an event showing', () => {
    const s = on();
    const fired = tick(s, s.due!, Math.random, id);
    expect(tick(fired, s.due! + MIN, Math.random, id)).toBe(fired);
    expect(tick(tick(fired, s.due! + 2 * MIN, Math.random, id), s.due! + 3 * MIN, Math.random, id).event).toEqual(fired.event);
  });
  it('off: never fires', () => {
    expect(tick(initial('app'), 10 ** 13, Math.random, id).event).toBeNull();
    const s = disable(on());
    expect(tick(s, 10 ** 13, Math.random, id).event).toBeNull();
  });
  it('closing with another timer schedules the next one from now', () => {
    const fired = tick(on(), 5.5 * MIN, Math.random, id);
    const next = close(fired, fired.event!.id, true, 20 * MIN, () => 0);
    expect(next.event).toBeNull();
    expect(next.on).toBe(true);
    expect(next.due).toBe(20 * MIN + 3 * MIN);
  });
  it('another timer with a new earliest and latest: the next one comes in that range, and it is kept', () => {
    const fired = tick(on(), 5.5 * MIN, Math.random, id);
    const next = close(fired, fired.event!.id, true, 20 * MIN, () => 0, { min: 10, max: 15 });
    expect(next).toMatchObject({ on: true, event: null, min: 10, max: 15, due: 30 * MIN });
    expect(close(fired, fired.event!.id, true, 20 * MIN, () => 0.999, { min: 0, max: 999 }).max).toBe(MAX_MINUTES);
  });
  it('closing without another timer turns it off', () => {
    const fired = tick(on(), 5.5 * MIN, Math.random, id);
    const off = close(fired, fired.event!.id, false, 20 * MIN, Math.random);
    expect(off).toMatchObject({ on: false, event: null, due: null });
  });
  it('closing an event that is not the one showing does nothing (no stale reopen, no double close)', () => {
    const fired = tick(on(), 5.5 * MIN, Math.random, id);
    expect(close(fired, 'other', true, 0, Math.random)).toBe(fired);
    const closed = close(fired, fired.event!.id, true, 6 * MIN, Math.random);
    expect(close(closed, fired.event!.id, false, 7 * MIN, Math.random)).toBe(closed);
  });
  it('disabling while an event shows ends it', () => {
    const fired = tick(on(), 5.5 * MIN, Math.random, id);
    expect(disable(fired)).toMatchObject({ on: false, event: null, due: null });
  });
});

describe('scopes', () => {
  it('a new night starts over: the old timer and event are gone', () => {
    const s = tick(enable(initial('night:a:1'), DEFAULT_RANGE, 0, Math.random), 10 ** 9, Math.random, id);
    expect(s.event).not.toBeNull();
    const next = rescope(s, 'night:a:2');
    expect(next).toMatchObject({ scope: 'night:a:2', on: false, due: null, event: null });
    expect(rescope(next, 'night:a:2')).toBe(next);
  });
  it('a stored state from another scope is not used', () => {
    const s = enable(initial('night:a:1'), DEFAULT_RANGE, 0, Math.random);
    expect(cleanState(JSON.parse(JSON.stringify(s)), 'app')).toMatchObject({ scope: 'app', on: false, due: null });
    expect(cleanState(JSON.parse(JSON.stringify(s)), 'night:a:1')).toEqual(s);
  });
  it('a damaged state is off', () => {
    expect(cleanState('x', 'app')).toEqual(initial('app'));
    expect(cleanState({ scope: 'app', on: true, event: { id: 'x', color: 'mauve', at: 1 } }, 'app').event).toBeNull();
  });
  it('back from a room: a time that passed meanwhile starts over instead of firing at once', () => {
    const s = enable(initial('app'), DEFAULT_RANGE, 0, () => 0);
    const back = resumeAfter(s, 60 * MIN, 61 * MIN, () => 0);
    expect(back.due).toBe(61 * MIN + 3 * MIN);
    // A time still ahead stays.
    expect(resumeAfter(s, MIN, 2 * MIN, () => 0)).toBe(s);
  });
});
