import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { phone, show } from '../../testDom';
import Play from '../../screens/Play';
import { AppProvider } from '../../state/AppState';
import { loadGame } from '../lazy';
import diceRoulette from './index';

beforeEach(() => {
  phone.clear();
  phone.set('prost:players', JSON.stringify(['Lena', 'Tom'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }))));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

const open = async () => {
  await loadGame(diceRoulette);
  const s = await show(
    <AppProvider>
      <Play game={diceRoulette} />
    </AppProvider>,
  );
  await s.wait(10);
  return s;
};
const saved = () => JSON.parse(phone.get('prost:dice-roulette:game')!);

describe('Dice Roulette', () => {
  it('keeps glasses picked while the die is rolling', async () => {
    const s = await open();
    s.tap('Roll');
    s.tap('Glass & mode');
    s.tap('Wine');
    await s.wait(1500);
    expect(saved().rolls).toBe(1);
    expect(saved().glass).toBe('wine');
    await s.close();
  });

  it('changes the glasses on the table without trouble, back and forth', async () => {
    const s = await open();
    s.tap('Glass & mode');
    for (const kind of ['Beer', 'Tumbler', 'Wine', 'Water', 'Tumbler']) {
      s.tap(kind);
      await s.wait(50);
      expect(s.box.querySelectorAll('.dr-glass')).toHaveLength(6);
    }
    await s.close();
  });

  it('has the way back to the games on its end screen', async () => {
    phone.set('prost:dice-roulette:game', JSON.stringify({ mode: 'clean', glass: 'beer', cups: Array(6).fill(false), turn: 0, rolls: 9, last: { n: 0, by: 'Tom', filled: false } }));
    const s = await open();
    expect(s.text()).toContain('Tom drank the last cup');
    expect(s.has('Play again')).toBe(true);
    expect(s.has('Back to games')).toBe(true);
    await s.close();
  });
});
