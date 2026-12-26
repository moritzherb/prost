import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { phone, show } from '../../testDom';
import Play from '../../screens/Play';
import { AppProvider } from '../../state/AppState';
import * as fx from '../../lib/fx';
import * as dice from '../../lib/pushLuck';
import { loadGame } from '../lazy';
import readySteadyGo from './index';

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** The game on the table, the first throw to come. */
const play = async () => {
  phone.set('prost:players', JSON.stringify(['Lena', 'Tom', 'Mia'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }))));
  await loadGame(readySteadyGo);
  const s = await show(
    <AppProvider>
      <Play game={readySteadyGo} />
    </AppProvider>,
  );
  await s.wait(10);
  s.tap('Let’s go');
  await s.wait(10);
  const throws = vi.spyOn(dice, 'throwDice');
  const roll = async (value: number) => {
    throws.mockReturnValue([value]);
    s.tap('Roll');
    await s.wait(2000);
  };
  return { ...s, roll };
};

describe('Ready Steady Go', () => {
  it('has no clean-table switch', () => {
    expect(readySteadyGo.table).toBe('full');
  });

  it('says what happens above the icons, which stand above the three boxes, with the die under them', async () => {
    const s = await play();
    const order = s.box.querySelector('.rsg')!.all().map((n) => n.className.split(' ')[0]).filter((c) => ['rsg-says', 'rsg-item', 'rsg-role', 'rsg-felt', 'sticky-action'].includes(c));
    expect(order).toEqual(['rsg-says', 'rsg-item', 'rsg-item', 'rsg-item', 'rsg-role', 'rsg-role', 'rsg-role', 'rsg-felt', 'sticky-action']);
    await s.close();
  });

  it('keeps the same parts from the first throw to the end of the round, so nothing moves', async () => {
    const s = await play();
    const parts = () => s.box.querySelector('.rsg')!.children.map((n) => n.className);
    const first = parts();
    await s.roll(3);
    expect(parts()).toEqual(first);
    for (const v of [6, 6, 6]) await s.roll(v);
    expect(s.text()).toContain('Round over');
    expect(parts().filter((c) => c !== 'rsg-felt')).toEqual(first.filter((c) => c !== 'rsg-felt'));
    await s.close();
  });

  it('ends with confetti over a glass that empties, and says for each player what they did', async () => {
    const party = vi.spyOn(fx, 'celebrate').mockImplementation(() => {});
    const s = await play();
    for (const v of [6, 6, 6]) await s.roll(v);
    expect(party).not.toHaveBeenCalled();
    s.tap('End game');
    await s.wait(10);
    expect(party).toHaveBeenCalledTimes(1);
    expect(s.box.querySelectorAll('.rsg-beer')).toHaveLength(1);
    expect(s.box.querySelectorAll('.rsg-counts')).toHaveLength(3);
    for (const name of ['Lena', 'Tom', 'Mia']) expect(s.text()).toContain(name);
    await s.close();
  });
});
