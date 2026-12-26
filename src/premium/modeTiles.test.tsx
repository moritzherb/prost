import { type FakeNode, show } from '../testDom';
import { act, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ModeSeg } from './RulesBits';

/* No layout in these tests: the widths are given, as a phone 375 wide measures them. */
vi.stubGlobal('getComputedStyle', () => ({ fontSize: '20px' }));

it('modes stand two or three in a row, so a tile is wide enough for a long word', () => {
  const row = (n: number) => renderToStaticMarkup(<ModeSeg value="0" feature="trash.modes" modes={Array.from({ length: n }, (_, i) => ({ id: `${i}`, name: `${i}` }))} onPick={() => {}} />).match(/class="(seg [^"]*)"/)?.[1];
  expect([2, 3, 4, 5].map(row)).toEqual(['seg two', 'seg three', 'seg two', 'seg three']);
});

it('a mode’s name too long for its tile gets smaller, instead of running over the edge', async () => {
  let german: (on: boolean) => void;
  const Modes = () => {
    const [de, set] = useState(false);
    german = set;
    return <ModeSeg value="classic" feature="trash.modes" modes={[{ id: 'classic', name: de ? 'Klassisch' : 'Classic' }, { id: 'speed', name: 'Speed' }]} onPick={() => {}} />;
  };
  const ui = await show(<Modes />);
  const [name, other] = ui.box.querySelectorAll('.seg-main') as FakeNode[];
  Object.assign(name, { scrollWidth: 94, clientWidth: 78 });
  Object.assign(other, { scrollWidth: 50, clientWidth: 78 });
  act(() => german(true));
  expect(name.textContent).toBe('Klassisch');
  expect(parseFloat(String(name.style.fontSize))).toBeLessThanOrEqual((20 * 78) / 94);
  expect(other.style.fontSize || '').toBe('');
  await ui.close();
});
