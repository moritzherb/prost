import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setHeld } from '../../lib/hold';
import { AppProvider, type Player } from '../../state/AppState';
import { phone, show } from '../../testDom';
import Pairs from './Pairs';

const two = ['Lena', 'Tom'].map((name, i): Player => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  setHeld(false);
  vi.useRealTimers();
});

it('Pairs: two cards just turned over stay up while Shot-o-Clock is over the game', async () => {
  const s = await show(
    <AppProvider>
      <Pairs players={two} exit={() => {}} />
    </AppProvider>,
  );
  s.tap('Deal the cards');
  s.tap('Card 1');
  s.tap('Card 2');
  expect(s.text()).toMatch(/No match|A pair!/);
  setHeld(true);
  await s.wait(20_000);
  expect(s.text()).toMatch(/No match|A pair!/);
  setHeld(false);
  await s.wait(5000);
  expect(s.text()).not.toMatch(/No match|A pair!/);
  await s.close();
});
