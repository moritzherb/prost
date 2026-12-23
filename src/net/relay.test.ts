import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InOrder } from './relay';

describe('a connection hands its messages on in the order they were sent', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // relay.ts runs in the browser: its timers are window's.
    (globalThis as { window?: unknown }).window = globalThis;
  });
  afterEach(() => vi.useRealTimers());

  const make = () => {
    const got: string[] = [];
    return { got, q: new InOrder<string>((d) => got.push(d), 1000) };
  };

  it('a later message waits for an earlier one that took a slower road', () => {
    const { got, q } = make();
    q.push(1, 'a');
    q.push(3, 'c');
    q.push(2, 'b');
    expect(got).toEqual(['a', 'b', 'c']);
  });

  it('an old state that comes after a newer one never overwrites it', () => {
    const { got, q } = make();
    q.push(2, 'new');
    vi.advanceTimersByTime(1000); // 1 never came: go on without it
    q.push(1, 'old');
    q.push(2, 'new again');
    expect(got).toEqual(['new']);
  });

  it('a lost message holds the rest back only for a moment', () => {
    const { got, q } = make();
    q.push(1, 'a');
    q.push(3, 'c');
    q.push(4, 'd');
    expect(got).toEqual(['a']);
    vi.advanceTimersByTime(999);
    expect(got).toEqual(['a']);
    vi.advanceTimersByTime(1);
    expect(got).toEqual(['a', 'c', 'd']);
    q.push(5, 'e');
    expect(got).toEqual(['a', 'c', 'd', 'e']);
  });

  it('a lost message holds the rest back only for a moment, also while more keep coming', () => {
    const { got, q } = make();
    q.push(1, 'a');
    for (const [n, d] of [[3, 'c'], [4, 'd'], [5, 'e']] as const) {
      q.push(n, d);
      vi.advanceTimersByTime(400);
    }
    expect(got).toEqual(['a', 'c', 'd', 'e']);
    // A second gap has a full wait of its own.
    q.push(7, 'g');
    vi.advanceTimersByTime(999);
    expect(got).toHaveLength(4);
    vi.advanceTimersByTime(1);
    expect(got).toEqual(['a', 'c', 'd', 'e', 'g']);
  });

  it('messages from an older app (no number) go on at once', () => {
    const { got, q } = make();
    q.push(undefined, 'x');
    q.push(undefined, 'y');
    expect(got).toEqual(['x', 'y']);
  });
});
