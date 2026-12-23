import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fire, phone, show } from '../../testDom';
import Play from '../../screens/Play';
import { AppProvider } from '../../state/AppState';
import { loadGame } from '../lazy';
import doubleTrouble from './index';

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('Double Trouble', () => {
  it('starting over while the die still rolls stays started over', async () => {
    phone.set('prost:players', JSON.stringify(['Lena', 'Tom'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }))));
    phone.set('prost:double-trouble:game', JSON.stringify({ cells: ['Sing', ...Array(35).fill(null)], current: 0, phase: 'row', row: null, col: null }));
    await loadGame(doubleTrouble);
    const s = await show(
      <AppProvider>
        <Play game={doubleTrouble} />
      </AppProvider>,
    );
    await s.wait(10);
    s.tap('Roll the row');
    await s.wait(200);
    // The button in the bar, then the red one that confirms it.
    s.tap('Start over');
    await s.wait(300);
    const confirm = s.box.parentNode!.querySelectorAll('button').filter((b) => b.textContent === 'Start over').at(-1)!;
    fire(confirm, 'click');
    expect(s.text()).toContain('Who starts?');
    await s.wait(2000);
    expect(s.text()).toContain('Who starts?');
    s.tap('Let’s go');
    expect(s.find('Roll the row')!.hasAttribute('disabled')).toBe(false);
    await s.close();
  });
});
