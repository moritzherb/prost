import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fire, phone, show } from '../../testDom';
import { AppProvider } from '../../state/AppState';
import pizzaBox from './index';
import { START } from './logic';
import PizzaBox from './PizzaBox';

const players = ['Lena', 'Tom', 'Mia'].map((name, i) => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));
// The floor of the box in these tests (testDom.ts).
const W = 340;

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

async function open() {
  const s = await show(
    <AppProvider>
      <PizzaBox players={players as never} exit={() => {}} />
    </AppProvider>,
  );
  s.tap('Let’s go');
  // An event at time 0 would get the clock's time instead (React).
  await s.wait(10);
  const q = (sel: string) => s.box.querySelector(sel);
  const at = (type: string, sel: string, x: number, y: number) => fire(q(sel)!, type, { pointerId: 1, clientX: x * W, clientY: y * W });
  return {
    ...s,
    q,
    /** Where the coin is put, in floor widths. */
    coin: () => {
      const [x, y] = [...String(q('.pz-coin')!.style.transform).matchAll(/(-?[\d.]+)cqw/g)].map((m) => +m[1] / 100);
      return { x, y };
    },
    /** Take the coin, move it by dx, dy in `ms`, let go; then wait until it lies still. */
    toss: async (dx: number, dy: number, ms = 60) => {
      at('pointerdown', '.pz-coin', START.x, START.y);
      for (let i = 1; i <= 3; i++) {
        await s.wait(ms / 3);
        at('pointermove', '.pz-coin', START.x + (dx * i) / 3, START.y + (dy * i) / 3);
      }
      at('pointerup', '.pz-coin', START.x + dx, START.y + dy);
      await s.wait(6000);
    },
    /** A line round the coin, this much of the whole way. */
    draw: async (c: { x: number; y: number }, turns: number) => {
      // From the side where there is room.
      const a0 = Math.atan2(0.5 - c.y, 0.5 - c.x);
      const p = (k: number): [number, number] => [c.x + 0.12 * Math.cos(a0 + k * turns * 2 * Math.PI), c.y + 0.12 * Math.sin(a0 + k * turns * 2 * Math.PI)];
      at('pointerdown', '.pz-pen', ...p(0));
      for (let k = 1; k <= 20 && q('.pz-pen'); k++) at('pointermove', '.pz-pen', ...p(k / 20));
      if (q('.pz-pen')) at('pointerup', '.pz-pen', ...p(1));
      await s.wait(600);
    },
    parts: () => q('.pz')!.childNodes.map((n) => (n as { className?: string }).className?.replace(' pz-idle', '')),
  };
}

describe('Pizza Box', () => {
  it('however hard or wide the coin is thrown, it lands in the box', async () => {
    for (const [dx, dy] of [[0, -1.2], [2, -0.3], [-2, -0.3], [0.1, -0.35]]) {
      const s = await open();
      await s.toss(dx, dy);
      const c = s.coin();
      expect(s.text()).toContain('Draw a circle round the coin');
      expect(Math.min(c.x, c.y, 1 - c.x, 1 - c.y)).toBeGreaterThan(0.06);
      await s.close();
    }
  });

  it('the coin stays under the finger, and put down in front of the box it is not thrown', async () => {
    const s = await open();
    fire(s.q('.pz-coin')!, 'pointerdown', { pointerId: 1, clientX: START.x * W, clientY: START.y * W });
    await s.wait(400);
    fire(s.q('.pz-coin')!, 'pointermove', { pointerId: 1, clientX: 0.2 * W, clientY: 1.1 * W });
    expect(s.coin().x).toBeCloseTo(0.2);
    expect(s.coin().y).toBeCloseTo(1.1);
    await s.wait(400);
    fire(s.q('.pz-coin')!, 'pointerup', { pointerId: 1, clientX: 0.2 * W, clientY: 1.1 * W });
    await s.wait(6000);
    expect(s.coin()).toEqual(START);
    expect(s.text()).toContain('Hold the coin and throw it into the box');
    await s.close();
  });

  it('a circle is drawn by hand, all the way round; its rule shows in a bubble; nothing moves meanwhile', async () => {
    const s = await open();
    const parts = s.parts();
    await s.toss(0, -0.6);
    expect(s.parts()).toEqual(parts);
    const c = s.coin();
    await s.draw(c, 0.5);
    expect(s.text()).toContain('Go all the way round the coin');
    expect(s.q('.pz-spot')).toBe(null);
    await s.draw(c, 1.02);
    // Filled at once, and the note for the rule over the same screen.
    expect(s.q('.pz-spot')!.style.color).toMatch(/^#/);
    expect(s.parts().filter((p) => p !== 'rule-note-over')).toEqual(parts);
    // The test's screen has no typing of its own.
    const field = Object.entries(s.q('textarea')!).find(([k]) => k.startsWith('__reactProps'))![1] as { onChange: (e: unknown) => void };
    field.onChange({ target: { value: 'Swap seats' } });
    await s.wait(1);
    s.tap('Save the rule');
    await s.wait(600);
    expect(s.parts()).toEqual(parts);
    expect(s.coin()).toEqual(START);
    expect(s.q('.spot-bubble')).toBe(null);
    fire(s.q('.pz-spot')!, 'click');
    expect(s.q('.spot-bubble')!.textContent).toBe('Swap seats');
    fire(s.q('.pz')!, 'click');
    expect(s.q('.spot-bubble')).toBe(null);
    // Also while the pen is out: a tap is no line.
    let next = c;
    for (let i = 0; i < 20 && !s.q('.pz-pen'); i++) {
      await s.toss(i % 2 ? 1 : -1, -0.3);
      if (s.has(/Next/) && !s.q('.pz-pen')) s.tap(/Next/);
      await s.wait(600);
      next = s.coin();
    }
    expect(next).not.toEqual(c);
    // No finger holds quite still.
    ['pointerdown', 'pointermove', 'pointerup', 'click'].forEach((type, i) => fire(s.q('.pz-pen')!, type, { pointerId: 1, detail: 1, clientX: c.x * W + i, clientY: c.y * W }));
    expect(s.q('.spot-bubble')!.textContent).toBe('Swap seats');
    expect(s.text()).not.toContain('Go all the way round the coin');
    await s.close();
  });

  it('a new circle is drawn over the ones already there', async () => {
    const s = await open();
    const spots = () => s.box.querySelectorAll('.pz-spot').map((n) => n.getAttribute('aria-label') ?? 'new');
    const rule = async (text: string) => {
      const field = Object.entries(s.q('textarea')!).find(([k]) => k.startsWith('__reactProps'))![1] as { onChange: (e: unknown) => void };
      field.onChange({ target: { value: text } });
      await s.wait(1);
      s.tap('Save the rule');
      await s.wait(600);
    };
    await s.toss(0, -0.6);
    await s.draw(s.coin(), 1.02);
    await rule('One');
    for (let i = 0; i < 20 && !s.q('.pz-pen'); i++) {
      await s.toss(i % 2 ? 1 : -1, -0.3);
      if (s.has(/Next/) && !s.q('.pz-pen')) s.tap(/Next/);
      await s.wait(600);
    }
    await s.draw(s.coin(), 1.02);
    // Later in the picture is on top.
    expect(spots()).toEqual(['Rule 1', 'new']);
    await rule('Two');
    expect(spots()).toEqual(['Rule 1', 'Rule 2']);
    await s.close();
  });

  it('can be played without a finger that throws and draws', async () => {
    const s = await open();
    fire(s.q('.pz-coin')!, 'click', { detail: 0 });
    await s.wait(6000);
    fire(s.q('.pz-pen')!, 'click', { detail: 0 });
    await s.wait(600);
    expect(s.text()).toContain('Write a rule for your circle');
    await s.close();
  });

  it('has no clean-table switch', () => {
    expect(pizzaBox.table).toBe('full');
  });
});
