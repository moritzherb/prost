import { FakeNode } from '../testDom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { confetti } from './fx';

/* Where the confetti runs, not how it looks: the canvas takes every call and draws nothing. */
const pen: unknown = new Proxy(() => pen, { get: () => pen, set: () => true, apply: () => pen });
const body = document.body as unknown as FakeNode;
const falling = () => !!body.querySelector('.confetti-layer');
/** A game's screen with a big title, as at the end of a round. */
const screen = (title: string) => {
  const h2 = new FakeNode(1, 'H2');
  h2.className = 'bd-title big';
  h2.textContent = title;
  body.appendChild(h2);
  return h2;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(FakeNode.prototype, 'getContext').mockReturnValue(pen as never);
});
afterEach(() => {
  vi.advanceTimersByTime(5000);
  body.textContent = '';
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('ends by itself on the screen it was thrown on', () => {
  screen('Lena wins');
  confetti();
  vi.advanceTimersByTime(1500);
  expect(falling()).toBe(true);
  vi.advanceTimersByTime(3000);
  expect(falling()).toBe(false);
});

it('does not run on into the next screen', () => {
  const end = screen('Lena wins');
  confetti();
  vi.advanceTimersByTime(1000);
  end.remove();
  vi.advanceTimersByTime(50);
  expect(falling()).toBe(false);
});

it('nor when the next screen writes its title into the same line', () => {
  const end = screen('Lena wins');
  confetti();
  vi.advanceTimersByTime(1000);
  end.textContent = 'Speed';
  vi.advanceTimersByTime(50);
  expect(falling()).toBe(false);
});

it('falls inside a card laid over the table, or it would cover the name on that card', () => {
  const over = new FakeNode(1, 'DIV');
  over.className = 'tr-over';
  body.appendChild(over);
  confetti();
  expect(over.querySelector('.confetti-layer') !== null).toBe(true);
});

it('goes on when the end screen comes up just after it was thrown', () => {
  confetti();
  vi.advanceTimersByTime(100);
  screen('Lena wins');
  vi.advanceTimersByTime(1500);
  expect(falling()).toBe(true);
});
