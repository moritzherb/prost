import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { phone, show } from '../../testDom';
import { sfx } from '../../lib/fx';
import { AppProvider } from '../../state/AppState';
import { field } from './fields';
import { BOARDS } from './boards';
import { useRoll } from './bits';
import Play from './Play';

// The board’s picture and the 3D dice need a real screen; the game itself doesn’t.
vi.mock('./scene', () => ({
  Scene: class {
    onAway = null;
    destroy() {}
    resize() {}
    setInsets() {}
    setBoard() {}
    setPawns() {}
    follow() {}
    showAll() {}
    hop = async () => {};
    travel = async () => {};
    cross = async () => {};
  },
}));
vi.mock('./bits', async (original) => ({ ...(await original<object>()), PawnIcon: () => null, BigDie: () => null, TossStage: () => null }));

const players = ['Anna', 'Ben'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }));

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

it('takes every tap, however fast: Done and the next roll right after it', async () => {
  const board = { ...BOARDS[0], fields: [field('start'), ...Array.from({ length: 30 }, () => field('cheers')), field('goal')] };
  const s = await show(
    <AppProvider>
      <Play board={board} players={players} pawns={{ Anna: {}, Ben: {} } as never} exit={() => {}} onAgain={() => {}} />
    </AppProvider>,
  );
  s.tap('Roll the die');
  await s.wait(3000);
  s.tap('Done');
  await s.wait(20);
  expect(s.text()).toContain('Ben');
  s.tap('Roll the die');
  await s.wait(20);
  // Rolling: a second tap on the same button is not a second roll.
  expect(s.find('Roll the die')!.hasAttribute('disabled')).toBe(true);
  await s.wait(3000);
  expect(s.has('Done')).toBe(true);
  await s.close();
});

it('a die still rolling when the game is left makes no sound any more', async () => {
  const pop = vi.spyOn(sfx, 'pop');
  function Roll() {
    const { roll } = useRoll();
    return <button onClick={() => void roll()}>Roll</button>;
  }
  const s = await show(<Roll />);
  s.tap('Roll');
  await s.close();
  await vi.advanceTimersByTimeAsync(5000);
  expect(pop).not.toHaveBeenCalled();
});
