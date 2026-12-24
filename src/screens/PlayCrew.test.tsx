import { act, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GameDefinition, GameProps } from '../games/types';
import { useCrewButton } from '../lib/turn';
import { AppProvider, useApp } from '../state/AppState';
import { phone, show } from '../testDom';
import OnlinePlay from './OnlinePlay';
import Play from './Play';

vi.mock('../net/RoomProvider', () => ({ useRoom: () => ({ status: 'open', role: 'host', myId: 'h', code: 'KX7Q', members: [], onGame: () => () => {}, sendTo() {}, sendToHost: () => true }) }));

// (The room's crew sheet makes its join link of it.)
Object.assign(location, { hostname: 'app.invalid' });

const Setup = ({ players }: GameProps) => {
  useCrewButton('crew');
  return <p>Page: {players.map((p) => p.name).join(' ')}.</p>;
};
const Dealing = ({ onDeal }: { onDeal: () => void }) => {
  useCrewButton('crew');
  return <button onClick={onDeal}>Deal the cards</button>;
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

it.each([
  ['one phone', Play, 'component'],
  ['a room', OnlinePlay, 'online'],
] as const)('a setup scrolled down is followed by a table that starts at its top (%s)', async (_where, Shell, part) => {
  const Game = () => {
    const [dealt, setDealt] = useState(false);
    return dealt ? <p>The table</p> : <Dealing onDeal={() => setDealt(true)} />;
  };
  // As in newer browsers, which answer with a promise: an effect must not hand that to React as its clean-up.
  const scrolled = vi.spyOn(window, 'scrollTo').mockImplementation((() => Promise.resolve()) as never);
  const s = await show(
    <AppProvider>
      <Shell game={{ id: 'rat-screw', name: 'ERS', minPlayers: 2, rules: [], [part]: Game } as unknown as GameDefinition} />
    </AppProvider>,
  );
  await s.wait(50);
  scrolled.mockClear();
  s.tap('Deal the cards');
  await s.wait(50);
  expect(s.text()).toContain('The table');
  expect(scrolled).toHaveBeenCalledWith(0, 0);
  scrolled.mockRestore();
  await s.close();
});
