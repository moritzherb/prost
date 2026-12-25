import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, type Player } from '../../state/AppState';
import { fire, phone, show } from '../../testDom';
import * as logic from './logic';
import LuckOfTheIrish from './LuckOfTheIrish';
import luckOfTheIrish from './index';

const crew = ['Lena', 'Tom', 'Mia'].map((name, i): Player => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));
type Screen = Awaited<ReturnType<typeof show>>;
let side: logic.Side;

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  vi.spyOn(logic, 'flipCoin').mockImplementation(() => side);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Lena starts; the round is flipped as `side` says and has been read. */
async function round(first: logic.Side) {
  const s = await show(
    <AppProvider>
      <LuckOfTheIrish players={crew} exit={() => {}} />
    </AppProvider>,
  );
  s.tap(/Lena/);
  s.tap('Let’s go');
  side = first;
  s.tap('Flip for the round');
  await s.wait(1600);
  return s;
}
const flip = async (s: Screen, came: logic.Side) => {
  s.tap('Flip the coin');
  side = came;
  s.tap('Heads');
  await s.wait(1000);
};
const up = (s: Screen) => s.box.querySelector('.loi-up-name')!.textContent;
const seat = (s: Screen, k: number) => s.box.querySelectorAll('.loi-seat')[k];

describe('Luck: the table', () => {
  it('says what both sides mean for the round, then keeps the one that came up in the corner', async () => {
    const s = await round('tails');
    expect(s.box.querySelector('.on')!.textContent).toContain('2 flips each');
    expect(s.box.querySelector('.loi-chosen')!.textContent).not.toContain('Tails');
    await s.wait(1600);
    expect(s.box.querySelector('.loi-chosen')!.textContent).toContain('Tails2 flips each');
    await s.close();
  });

  it('a right call shows with its player still up, then the next one comes up', async () => {
    const s = await round('heads');
    await s.wait(1600);
    await flip(s, 'heads');
    expect(up(s)).toBe('Lena');
    expect(s.box.querySelector('.good')).not.toBe(null);
    expect(seat(s, 0).getAttribute('aria-label')).toBe('Lena: Safe');
    await s.wait(1600);
    expect(up(s)).toBe('Tom');
    expect(s.box.querySelector('.loi-verdict')).toBe(null);
    await s.close();
  });

  it('a tap goes on to the next one at once', async () => {
    const s = await round('heads');
    fire(s.box.querySelector('.loi') as never, 'click');
    await flip(s, 'heads');
    fire(s.box.querySelector('.loi') as never, 'click');
    expect(up(s)).toBe('Tom');
    // The wait it cut short doesn't move anyone on a second time.
    await s.wait(3000);
    expect(up(s)).toBe('Tom');
    await s.close();
  });

  it('a coin given up lies in the middle with its owner, and theirs is marked gone', async () => {
    const s = await round('heads');
    await s.wait(1600);
    await flip(s, 'tails');
    expect(s.box.querySelectorAll('.loi-lying')).toHaveLength(1);
    expect(seat(s, 0).getAttribute('aria-label')).toBe('Lena: In the middle');
    s.tap('Leave it in the middle');
    expect(up(s)).toBe('Tom');
    await s.close();
  });

  it('the place for the round’s coin is round: no style of the whole app is called just "empty", whose padding stretched it', () => {
    for (const file of ['global', 'pop', 'premium', 'newgames', 'material']) expect(readFileSync(`src/styles/${file}.css`, 'utf8')).not.toMatch(/(^|[\n,]\s*)\.empty\s*[{,]/);
  });

  it('how many flips the round allows stands out, in the choice and in the corner', async () => {
    const s = await round('tails');
    expect(s.box.querySelectorAll('.loi-flips').map((n) => n.textContent)).toEqual(['1', '2']);
    await s.wait(1600);
    expect(s.box.querySelector('.loi-chosen')!.querySelector('.loi-flips')!.textContent).toBe('2');
    await s.close();
  });

  it('the penalty comes under who starts, all of it at the top, where no keyboard reaches the field', async () => {
    const s = await show(
      <AppProvider>
        <LuckOfTheIrish players={crew} exit={() => {}} />
      </AppProvider>,
    );
    const parts = [...s.box.querySelector('.bd')!.children].map((c) => c.className);
    expect(parts.findIndex((c) => c.includes('loi-setup'))).toBeGreaterThan(parts.findIndex((c) => c.includes('pick-grid')));
    expect(readFileSync('src/games/luck-of-the-irish/LuckOfTheIrish.css', 'utf8')).toMatch(/\.bd\.loi-set[^{]*:first-child \{\s*margin-top: 0;/);
    await s.close();
  });

  it('has no clean-table switch', () => {
    expect(luckOfTheIrish.table).toBe('full');
  });
});
