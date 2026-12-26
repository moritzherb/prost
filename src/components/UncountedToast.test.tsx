import { show } from '../testDom';
import { act } from 'react';
import { expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ say: null as null | ((why: string) => void) }));
vi.mock('../progress/sessions', () => ({ onUncounted: (fn: (why: string) => void) => ((m.say = fn), () => {}) }));
const { default: UncountedToast } = await import('./UncountedToast');

it('is one sentence with the die in it, not three columns side by side', async () => {
  const ui = await show(<UncountedToast />);
  act(() => m.say!('server'));
  // The box lays its parts out in a row (.toast): the words before the die, the die and the words after it are one part.
  const box = ui.box.querySelector('.toast')!;
  expect(box.childNodes.length).toBe(1);
  expect(box.textContent).toMatch(/^Game not counted.*No .*Dice or XP this time\.$/);
  await ui.close();
});
