import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { phone, show } from '../../testDom';
import { CrewButtonContext } from '../../lib/turn';
import { AppProvider } from '../../state/AppState';
import WhoDrinks from './WhoDrinks';

// The wheel stops on the second one.
vi.mock('../../lib/random', async (original) => ({ ...(await original<object>()), randomInt: () => 1 }));

const players = ['Anna', 'Ben', 'Cleo', 'Dan'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }));
const crewButton = vi.fn();
const wheel = (crew: typeof players) => (
  <AppProvider>
    <CrewButtonContext.Provider value={crewButton}>
      <WhoDrinks players={crew} exit={() => {}} />
    </CrewButtonContext.Provider>
  </AppProvider>
);

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

it('the result stays with the one it was for when someone else leaves the crew', async () => {
  const s = await show(wheel(players));
  s.tap('Spin');
  await s.wait(10_000);
  const name = () => s.box.querySelector('.result-name')!.textContent;
  expect(name()).toBe('Ben');
  await s.render(wheel(players.slice(1)));
  expect(name()).toBe('Ben');
  expect(s.box.querySelector('.spin-chip.chosen')!.textContent).toContain('Ben');
  expect(s.box.querySelector('.spin-chip.lit')!.textContent).toContain('Ben');
  await s.close();
});

it('nobody can leave while the wheel is turning', async () => {
  const s = await show(wheel(players));
  expect(crewButton).toHaveBeenLastCalledWith('crew');
  s.tap('Spin');
  expect(crewButton).toHaveBeenLastCalledWith(null);
  await s.wait(10_000);
  expect(crewButton).toHaveBeenLastCalledWith('crew');
  await s.close();
});

it('the whole screen takes the colour of the one it landed on, until the next spin', async () => {
  const ground = () => document.documentElement.style.getPropertyValue('--bg');
  const s = await show(wheel(players));
  expect(ground()).toBe('');
  s.tap('Spin');
  await s.wait(10_000);
  expect(ground()).toBe('#ffd23f');
  s.tap('Spin again');
  expect(ground()).toBe('');
  await s.wait(10_000);
  await s.close();
  expect(ground()).toBe('');
});
