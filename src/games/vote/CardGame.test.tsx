import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { phone, show } from '../../testDom';
import { loadStats } from '../../lib/stats';
import { finishGame } from '../../progress/sessions';
import { AppProvider } from '../../state/AppState';
import CardGame from './CardGame';

vi.mock('../../progress/sessions', async (original) => ({ ...(await original<object>()), finishGame: vi.fn(async () => {}) }));

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

it('a deck played to its end is one game in the profile, and its end is reported once', async () => {
  const players = [{ id: 'a', name: 'Anna', avatar: '🙂', color: '#ffd23f' }];
  const s = await show(
    <AppProvider>
      <CardGame players={players} exit={() => {}} game="ten-but" cards={['one', 'two', 'three']} Card={({ round }) => <>{round.text}</>} />
    </AppProvider>,
  );
  for (const label of ['Next', 'Next', 'Finish game']) {
    s.tap(label);
    await s.wait(20_000);
  }
  expect(s.text()).toContain('All cards played');
  expect(loadStats().played).toEqual({ 'ten-but': 1 });
  expect(finishGame).toHaveBeenCalledTimes(1);
  s.tap('Play again');
  s.tap('Next');
  expect(loadStats().played).toEqual({ 'ten-but': 2 });
  await s.close();
});

it('a double tap on Next skips no card', async () => {
  const s = await show(
    <AppProvider>
      <CardGame players={[]} exit={() => {}} game="ten-but" cards={['one', 'two', 'three']} Card={({ round }) => <>{round.text}</>} />
    </AppProvider>,
  );
  s.tap('Next');
  await s.wait(150);
  s.tap('Next');
  expect(s.text()).toContain('2 of 3');
  await s.wait(1000);
  s.tap('Next');
  expect(s.text()).toContain('3 of 3');
  await s.close();
});
