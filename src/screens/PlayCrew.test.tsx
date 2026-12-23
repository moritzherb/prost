import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GameDefinition, GameProps } from '../games/types';
import { useCrewButton } from '../lib/turn';
import { AppProvider, useApp } from '../state/AppState';
import { phone, show } from '../testDom';
import Play from './Play';

const Setup = ({ players }: GameProps) => {
  useCrewButton('crew');
  return <p>Page: {players.map((p) => p.name).join(' ')}.</p>;
};
let add: (name: string) => void;
const Outside = () => {
  add = useApp().addPlayer;
  return null;
};

beforeEach(() => {
  phone.clear();
  phone.set('prost:players', JSON.stringify(['Lena', 'Tom'].map((name, i) => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }))));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => void vi.useRealTimers());

it('the page behind the crew sheet stays as it is until the sheet closes', async () => {
  const s = await show(
    <AppProvider>
      <Outside />
      <Play game={{ id: 'bus-driver', name: 'Bus Driver', minPlayers: 2, rules: [], component: Setup } as unknown as GameDefinition} />
    </AppProvider>,
  );
  expect(s.text()).toContain('Page: Lena Tom.');
  s.tap('The crew');
  act(() => add('Mia'));
  await s.wait(300);
  expect(s.has('Remove Mia')).toBe(true);
  expect(s.text()).toContain('Page: Lena Tom.');
  s.tap('Done');
  await s.wait(300);
  expect(s.text()).toContain('Page: Lena Tom Mia.');
  await s.close();
});
