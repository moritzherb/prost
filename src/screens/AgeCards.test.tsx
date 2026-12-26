import { beforeEach, expect, it, vi } from 'vitest';

const laid: string[] = [];
const phone = vi.hoisted(() => ({ native: null as object | null }));
vi.mock('../lib/native', async (real) => ({ ...(await real<object>()), get native() { return phone.native; } }));
vi.mock('../lib/themeColor', async (real) => ({ ...(await real<object>()), tintTop: (c: string) => (laid.push(c), () => laid.splice(laid.indexOf(c), 1)) }));

import { lightIconsOn } from '../lib/themeColor';
import { show } from '../testDom';
import AgeCards from './AgeCards';

beforeEach(() => void (laid.length = 0));

it('store app: the clock is dark over the light corner cards and light over their backs, and follows the screen again after', async () => {
  phone.native = { platform: 'ios' };
  const { render, close } = await show(<AgeCards down={false} />);
  expect(laid.map(lightIconsOn)).toEqual([false]);
  await render(<AgeCards down />);
  expect(laid.map(lightIconsOn)).toEqual([true]);
  await close();
  expect(laid).toEqual([]);
});

it('website: the browser keeps the colour of its own bar', async () => {
  phone.native = null;
  await show(<AgeCards down={false} />);
  expect(laid).toEqual([]);
});
