import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setHeld } from '../../lib/hold';
import { AppProvider, type Player } from '../../state/AppState';
import { phone, show } from '../../testDom';
import BoardRide from './BoardRide';
import BusDriver from './BusDriver';
import ClassicRide from './ClassicRide';

const crew = ['Lena', 'Tom', 'Mia'].map((name, i): Player => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));
type Screen = Awaited<ReturnType<typeof show>>;
const ANSWER = /Red|Higher|Inside|Yes|♥/;
/** Answers until a verdict of that kind is on the table. */
async function until(s: Screen, verdict: RegExp) {
  for (let i = 0; i < 100; i++) {
    if (!s.has(ANSWER)) s.tap(/Pick card/);
    s.tap(ANSWER);
    if (verdict.test(s.text())) return;
    if (s.has(/Start over|Try again/)) s.tap(/Start over|Try again/);
    await s.wait(3000);
  }
  throw new Error('never came');
}

beforeEach(() => {
  phone.clear();
  // The same cards in every run.
  let seed = 7;
  vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 48271) % 2147483647) / 2147483647);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  setHeld(false);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Bus Driver: the answers come up where the button for the next one was', () => {
  it('a double tap on “Next” doesn’t answer for the next player', async () => {
    const s = await show(
      <AppProvider>
        <BusDriver players={crew} exit={() => {}} />
      </AppProvider>,
    );
    s.tap('Deal the cards');
    s.tap('Let’s go');
    await s.wait(1000);
    s.tap(/Red/);
    await s.wait(1000);
    s.tap(/Next/);
    await s.wait(150);
    expect(s.text()).toContain('2 of 3');
    s.tap(/Red/);
    expect(s.has(/Next/)).toBe(false);
    await s.wait(1000);
    s.tap(/Red/);
    expect(s.has(/Next/)).toBe(true);
    await s.close();
  });

  const rides = {
    classic: () => <ClassicRide driver={crew[0]} onFinish={() => {}} />,
    '1-2-1-2-1': () => <BoardRide driver={crew[0]} mode="zigzag" onFinish={() => {}} />,
  };
  for (const [name, ride] of Object.entries(rides))
    it(`a double tap on “Start over” doesn’t answer the first question (${name})`, async () => {
      const s = await show(<AppProvider>{ride()}</AppProvider>);
      await until(s, /Drink/);
      await s.wait(1000);
      s.tap('Start over');
      await s.wait(150);
      s.tap(ANSWER);
      expect(s.has(ANSWER)).toBe(true);
      await s.wait(1000);
      s.tap(ANSWER);
      expect(s.has(ANSWER)).toBe(false);
      await s.close();
    });

  for (const [name, ride] of Object.entries(rides))
    it(`the next question waits while Shot-o-Clock is over the game (${name})`, async () => {
      const s = await show(<AppProvider>{ride()}</AppProvider>);
      await until(s, /Correct/);
      setHeld(true);
      await s.wait(20_000);
      expect(s.text()).toContain('Correct');
      setHeld(false);
      await s.wait(5000);
      expect(s.text()).not.toContain('Correct');
      await s.close();
    });

  it('a ride that repeats the question after a miss doesn’t say “Start over”', async () => {
    const s = await show(
      <AppProvider>
        <ClassicRide driver={crew[0]} onWrong="stay" onFinish={() => {}} />
      </AppProvider>,
    );
    await until(s, /Drink/);
    expect(s.has('Start over')).toBe(false);
    s.tap('Try again');
    expect(s.has(ANSWER)).toBe(true);
    await s.close();
  });
});
