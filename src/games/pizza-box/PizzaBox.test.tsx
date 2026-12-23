import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fire, phone, show } from '../../testDom';
import { AppProvider } from '../../state/AppState';
import { START } from './logic';
import PizzaBox from './PizzaBox';

const players = ['Lena', 'Tom', 'Mia'].map((name, i) => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('Pizza Box: the coin', () => {
  it('lies ready at the bottom again after a flick that left the box', async () => {
    const s = await show(
      <AppProvider>
        <PizzaBox players={players as never} exit={() => {}} />
      </AppProvider>,
    );
    s.tap('Let’s go');
    const coin = () => s.box.querySelector('.pz-coin')!;
    const ready = `translate(${START.x * 100}cqw, ${START.y * 100}cqw) translate(-50%, -50%)`;
    expect(coin().style.transform).toBe(ready);
    // A quick flick straight up: over the far edge.
    fire(coin(), 'pointerdown', { pointerId: 1, clientX: 170, clientY: 394 });
    await s.wait(20);
    fire(coin(), 'pointermove', { pointerId: 1, clientX: 170, clientY: 350 });
    await s.wait(20);
    fire(coin(), 'pointerup', { pointerId: 1, clientX: 170, clientY: 300 });
    await s.wait(3000);
    expect(s.text()).toContain('misses the next turn');
    expect(coin().style.transform).toBe(ready);
    await s.close();
  });
});
