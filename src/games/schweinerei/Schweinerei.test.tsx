import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fire, phone, show } from '../../testDom';
import { setDevEntitlements } from '../../premium/store';
import { AppProvider } from '../../state/AppState';
import type { Pose } from './logic';
import Schweinerei from './Schweinerei';

const players = ['Lena', 'Tom'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }));
const land = vi.hoisted(() => ({ pigs: ['back', 'side'] as string[] }));
vi.mock('./logic', async (original) => {
  const real = await original<typeof import('./logic')>();
  return { ...real, throwPigs: () => real.score(land.pigs[0] as Pose, land.pigs[1] as Pose) };
});

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => {
  setDevEntitlements([]);
  vi.useRealTimers();
});

const start = async () => {
  const s = await show(
    <AppProvider>
      <Schweinerei players={players as never} exit={() => {}} />
    </AppProvider>,
  );
  s.tap('Let’s go');
  const pigs = () => s.box.querySelector('.sw-spot')!;
  return {
    ...s,
    /** Swings the pigs up and lets go (or the phone takes the touch away). */
    async swing(end = 'pointerup') {
      fire(pigs(), 'pointerdown', { pointerId: 1, clientX: 170, clientY: 340 });
      await s.wait(30);
      fire(pigs(), 'pointermove', { pointerId: 1, clientX: 170, clientY: 280 });
      await s.wait(30);
      fire(pigs(), 'pointermove', { pointerId: 1, clientX: 170, clientY: 200 });
      fire(pigs(), end, { pointerId: 1, clientX: 170, clientY: 200 });
      await s.wait(2000);
    },
    async putDown() {
      fire(pigs(), 'pointerdown', { pointerId: 1, clientX: 170, clientY: 340 });
      await s.wait(200);
      fire(pigs(), 'pointerup', { pointerId: 1, clientX: 170, clientY: 340 });
      await s.wait(50);
    },
    turnPoints: () => s.box.querySelector('.mx-claim-value')!.textContent,
  };
};

describe('Pigs', () => {
  it('a swing throws the pigs and what they score adds up', async () => {
    const s = await start();
    await s.swing();
    expect(s.turnPoints()).toBe('+5');
    await s.close();
  });

  it('risk mode: the result says the points the throw really brought', async () => {
    setDevEntitlements(['premium']);
    phone.set('prost:schweinerei-rules', JSON.stringify({ risk: true }));
    const s = await start();
    await s.swing();
    expect(s.turnPoints()).toBe('+10');
    expect(s.box.querySelector('.sw-result-sub')!.textContent).toBe('+10');
    await s.close();
  });

  it('“That wasn’t a throw” is for the one who put the pigs down, not for the next player', async () => {
    const s = await start();
    await s.swing();
    await s.putDown();
    expect(s.text()).toContain('That wasn’t a throw');
    s.tap(/Into the pen/);
    await s.wait(50);
    expect(s.text()).not.toContain('That wasn’t a throw');
    await s.close();
  });

  it('a touch the phone takes away (a call, a system swipe) is no throw', async () => {
    const s = await start();
    await s.swing('pointercancel');
    expect(s.turnPoints()).toBe('+0');
    expect(s.box.querySelector('.sw-result')).toBeNull();
    await s.close();
  });
});
