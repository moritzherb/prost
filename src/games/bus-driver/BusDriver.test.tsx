import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setHeld } from '../../lib/hold';
import { AppProvider, type Player } from '../../state/AppState';
import { phone, show } from '../../testDom';
import BoardRide from './BoardRide';
import BusDriver from './BusDriver';
import ClassicRide from './ClassicRide';
import RideFinish from './RideFinish';
import Tiebreak from './Tiebreak';

const celebrate = vi.hoisted(() => vi.fn());
vi.mock('../../lib/fx', async (original) => ({ ...(await original<object>()), celebrate }));

const crew = ['Lena', 'Tom', 'Mia'].map((name, i): Player => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));
type Screen = Awaited<ReturnType<typeof show>>;
const ANSWER = /Red|Higher|Inside|Yes|♥|Hearts/;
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
  const next = () => (seed = (seed * 48271) % 2147483647);
  vi.spyOn(Math, 'random').mockImplementation(() => next() / 2147483647);
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((box) => {
    (box as unknown as Uint32Array)[0] = next();
    return box;
  });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  setHeld(false);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Bus Driver: every tap counts', () => {
  it('the first tap on an answer turns the card, straight after “Next” too', async () => {
    const s = await show(
      <AppProvider>
        <BusDriver players={crew} exit={() => {}} />
      </AppProvider>,
    );
    s.tap('Deal the cards');
    s.tap('Let’s go');
    s.tap(/Red/);
    s.tap(/Next/);
    expect(s.text()).toContain('2 of 3');
    s.tap(/Red/);
    expect(s.has(/Next/)).toBe(true);
    await s.close();
  });

  const rides = {
    classic: () => <ClassicRide driver={crew[0]} onFinish={() => {}} />,
    '1-2-1-2-1': () => <BoardRide driver={crew[0]} mode="zigzag" onFinish={() => {}} />,
  };
  for (const [name, ride] of Object.entries(rides)) {
    it(`the first tap after “Start over” turns the card (${name})`, async () => {
      const s = await show(<AppProvider>{ride()}</AppProvider>);
      await until(s, /Wrong|Same value/);
      s.tap('Start over');
      s.tap(ANSWER);
      expect(s.has(ANSWER)).toBe(false);
      await s.close();
    });

    it(`“Next” skips the wait after a right answer (${name})`, async () => {
      const s = await show(<AppProvider>{ride()}</AppProvider>);
      await until(s, /Correct/);
      s.tap('Next');
      expect(s.text()).not.toContain('Correct');
      expect(s.has(/Red|Higher|Inside|Yes|♥|Hearts|Pick card/)).toBe(true);
      await s.close();
    });
  }

  it('the dealer picked by chance only deals once told to, however big the crew', async () => {
    const twenty = Array.from({ length: 20 }, (_, i) => ({ ...crew[0], id: `q${i}`, name: `P${i}` }));
    const s = await show(
      <AppProvider>
        <BusDriver players={twenty} exit={() => {}} />
      </AppProvider>,
    );
    s.tap('Pick random Dealer');
    await s.wait(4000);
    expect(s.has('Pick random Dealer')).toBe(true);
    s.tap('Deal the cards');
    expect(s.has('Let’s go')).toBe(true);
    await s.close();
  });

  it('the finished ride goes on to its numbers by itself', async () => {
    const Ride = () => {
      const [ended, end] = useState(false);
      return ended ? <p>The numbers</p> : <ClassicRide driver={crew[0]} ids={['color']} onFinish={() => end(true)} />;
    };
    const s = await show(
      <AppProvider>
        <Ride />
      </AppProvider>,
    );
    await until(s, /All correct/);
    await s.wait(3000);
    expect(s.text()).toContain('The numbers');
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
    await until(s, /Wrong|Same value/);
    expect(s.has('Start over')).toBe(false);
    s.tap('Try again');
    expect(s.has(ANSWER)).toBe(true);
    await s.close();
  });

  it('right or wrong says only that, not who drinks what', async () => {
    const s = await show(
      <AppProvider>
        <BusDriver players={crew} exit={() => {}} />
      </AppProvider>,
    );
    s.tap('Deal the cards');
    s.tap('Let’s go');
    s.tap(/Red/);
    expect(s.box.querySelector('.bd-pop')?.textContent).toMatch(/^(Correct|Wrong)$/);
    await s.close();
    for (const ride of Object.values(rides)) {
      const r = await show(<AppProvider>{ride()}</AppProvider>);
      await until(r, /Wrong|Same value/);
      expect(r.box.querySelector('.bd-pop')?.textContent).toMatch(/^(Wrong|Same value)$/);
      await r.close();
    }
  });

  it('confetti when the driver made it, on every phone that shows the end', async () => {
    celebrate.mockClear();
    const s = await show(
      <AppProvider>
        <RideFinish driver={crew[0]} stats={{ attempt: 1, drunk: 0, drawn: 5 }} />
      </AppProvider>,
    );
    expect(celebrate).toHaveBeenCalledTimes(1);
    await s.close();
  });
});

describe('Bus Driver: what stands where', () => {
  it('tiebreaker: how many are flipped stands above the deck and the pile, not under what the card did', async () => {
    const s = await show(
      <AppProvider>
        <Tiebreak tied={crew} onDone={() => {}} />
      </AppProvider>,
    );
    s.tap(/Flip/);
    await s.wait(2000);
    const table = s.box.querySelector('.tb-table')!;
    expect(table.children[0].textContent).toBe('1 flipped');
    expect(table.children[1].className).toBe('tb-cards');
    await s.close();
  });

  it('part 3 counts the attempts, without the sips (classic and board)', async () => {
    for (const ride of [<ClassicRide driver={crew[0]} onFinish={() => {}} />, <BoardRide driver={crew[0]} mode="zigzag" onFinish={() => {}} />]) {
      const s = await show(<AppProvider>{ride}</AppProvider>);
      expect(s.box.querySelector('.bd-player-sub')!.textContent).toBe('Attempt 1');
      await s.close();
    }
  });
});
