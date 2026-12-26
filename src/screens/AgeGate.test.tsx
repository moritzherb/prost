import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { fire, show } from '../testDom';
import AgeGate from './AgeGate';

it('asks one question over the cards; "Not yet" turns them face down until you go back', async () => {
  const yes = vi.fn();
  const { box } = await show(<AgeGate onConfirm={yes} />);
  // The cards come from the games themselves, loaded after the first frame.
  await act(async () => void (await import('./AgeCards')));
  const pile = () => box.querySelectorAll('.gate-pile')[0].className;
  const tap = (text: string) => fire(box.querySelectorAll('button').find((b) => b.textContent === text)!, 'click');
  expect(box.querySelectorAll('.gate-card').length).toBeGreaterThan(5);
  expect(box.querySelectorAll('.gate-ask')[0].querySelectorAll('button').map((b) => b.textContent)).toEqual(['Terms of use', 'Privacy policy', 'Not yet', 'Yes']);
  expect(pile()).not.toContain('down');
  tap('Not yet');
  expect(pile()).toContain('down');
  expect(yes).not.toHaveBeenCalled();
  tap('Go back');
  expect(pile()).not.toContain('down');
  tap('Yes');
  expect(yes).toHaveBeenCalledOnce();
});
