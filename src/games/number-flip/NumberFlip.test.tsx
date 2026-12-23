import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { phone, show } from '../../testDom';
import { setDevEntitlements } from '../../premium/store';
import { AppProvider } from '../../state/AppState';
import NumberFlip from './NumberFlip';

const dice = vi.hoisted(() => ({ next: [] as number[] }));
vi.mock('./logic', async (original) => ({ ...(await original<object>()), rollDie: () => dice.next.shift() ?? 1 }));

const players = ['Lena', 'Tom'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }));
const start = async () => {
  const s = await show(
    <AppProvider>
      <NumberFlip players={players} exit={() => {}} />
    </AppProvider>,
  );
  s.tap('Let’s go');
  return s;
};

beforeEach(() => {
  phone.clear();
  setDevEntitlements(['premium']);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  setDevEntitlements([]);
  vi.useRealTimers();
});

it('Time attack: time running out as the last flaps fall ends that box, not the next player’s', async () => {
  phone.set('prost:number-flip-setup', JSON.stringify({ mode: 'time', size: 9, level: 'normal', timeLimit: 15 }));
  const s = await start();
  const at = Date.now();
  dice.next = [6, 6, 6, 6, 6, 6, 4, 5];
  for (const flaps of [[3, 9], [4, 8], [5, 7], [1, 2, 6]]) {
    s.tap('Roll');
    await s.wait(1200);
    for (const n of flaps) s.tap(String(n));
    // The last ones go down just before the time is up.
    if (flaps.includes(6)) await s.wait(14_800 - (Date.now() - at));
    s.tap('Flip down');
    // In small steps: the screen is drawn again after each.
    for (let k = 0; k < 9; k++) await s.wait(100);
  }
  s.tap('Pass to Tom');
  await s.wait(3000);
  expect(s.text()).toContain('Tom’s box');
  s.tap('Roll');
  await s.close();
});

it('a damaged saved setup starts as the usual game', async () => {
  phone.set('prost:number-flip-setup', 'null');
  const s = await start();
  expect(s.text()).toContain('Round 1 of 3');
  await s.close();
});

it('Time attack says the time that is really set', async () => {
  phone.set('prost:number-flip-setup', JSON.stringify({ mode: 'time', size: 9, level: 'normal', timeLimit: 90 }));
  const s = await show(
    <AppProvider>
      <NumberFlip players={players} exit={() => {}} />
    </AppProvider>,
  );
  expect(s.box.querySelector('.nf-mode-text.on')!.textContent).toContain('90 seconds');
  await s.close();
});
