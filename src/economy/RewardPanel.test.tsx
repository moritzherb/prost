import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CloudError } from '../net/cloud';
import { fire, phone, show } from '../testDom';
import { collectRewards, type Waiting } from './ads';
import RewardPanel from './RewardPanel';
import { closeTop } from '../lib/layers';

vi.mock('./ads', async (original) => ({ ...(await original<object>()), collectRewards: vi.fn(), adsHere: () => false }));

const waiting: Waiting = { balance: 88, rewards: [{ session: 's1', game: 'war', coins: 12, day: null, ads: false, odds: [], ticket: null }] } as never;

beforeEach(() => {
  phone.clear();
  vi.mocked(collectRewards).mockReset();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame'] });
});
afterEach(() => vi.useRealTimers());

const open = async () => {
  const onGone = vi.fn();
  const s = await show(<RewardPanel waiting={waiting} onGone={onGone} />);
  await s.wait(1000);
  const backdrop = () => (document.body as unknown as { all: () => { className: string }[] }).all().find((n) => /sheet-backdrop/.test(n.className))!;
  return { ...s, onGone, tapOutside: () => (fire(backdrop() as never, 'pointerdown'), fire(backdrop() as never, 'click')) };
};

describe('the dice from finished games', () => {
  it('one tap on Collect pays and closes the box: no second look at the same amount', async () => {
    vi.mocked(collectRewards).mockResolvedValue({ paid: 12, balance: 100 });
    const s = await open();
    s.tap('Collect');
    await s.wait(400);
    expect(collectRewards).toHaveBeenCalledTimes(1);
    expect(s.onGone).toHaveBeenCalledTimes(1);
    await s.close();
  });

  it('only collecting closes it: not a tap beside it, Escape or the phone’s back button', async () => {
    const s = await open();
    s.tapOutside();
    // Escape and Android's back button both come through here: taken, so back doesn't leave the app either.
    expect(closeTop()).toBe(true);
    await s.wait(400);
    expect(s.onGone).not.toHaveBeenCalled();
    await s.close();
  });

  it('nobody is locked in: offline, or a server that never answers, brings a way out', async () => {
    for (const answer of [() => Promise.reject(new CloudError('offline')), () => new Promise<never>(() => {})]) {
      vi.mocked(collectRewards).mockImplementation(answer);
      const s = await open();
      s.tap('Collect');
      await s.wait(11_000);
      s.tap('Not now');
      await s.wait(400);
      expect(s.onGone).toHaveBeenCalledTimes(1);
      await s.close();
    }
  });

  it('collected on another phone before: says so, and then goes', async () => {
    vi.mocked(collectRewards).mockResolvedValue({ paid: 0, balance: 100 });
    const s = await open();
    s.tap('Collect');
    await s.wait(400);
    expect((document.body as unknown as { textContent: string }).textContent).toContain('collected already');
    await s.wait(3000);
    expect(s.onGone).toHaveBeenCalledTimes(1);
    await s.close();
  });
});
