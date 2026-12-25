import { fire, phone, show } from '../testDom';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/* The Premium sheet in the store app while the store, or the server, doesn't answer. */
vi.stubGlobal('__PROST_NATIVE__', { platform: 'ios', version: '1.0.0', storeSafe: true });
const m = vi.hoisted(() => ({ user: null as null | ((id: string | null) => void), dice: 0, sold: [] as object[], mine: [] as string[] }));
const rpc = vi.hoisted(() => async (fn: string, args?: { p_item: string }) => {
  if (fn === 'shop_catalog') return { data: { items: m.sold, prices: {} }, error: null };
  if (fn === 'shop_buy') return m.dice < 2000 ? { data: null, error: { code: 'P0004' } } : (m.mine.push(args!.p_item), { data: { new: true, balance: (m.dice -= 2000) }, error: null });
  return { data: fn === 'shop_mine' ? m.mine : null, error: null };
});
vi.mock('../net/cloud', async (real) => ({ ...(await real<object>()), cloudOn: true, signedIn: async () => ({ rpc }), cloudUserId: () => new Promise((yes) => (m.user = yes)) }));
const { default: Paywall } = await import('./Paywall');
const { getPaywall, openPaywall, closePaywall } = await import('./paywallStore');
const { unlocked } = await import('./catalog');

const app = (msg: object) => act(() => (window as never as { __prostNative: (m: object) => void }).__prostNative(msg));
let sent: { type: string }[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  phone.clear();
  document.body.textContent = '';
  sent = [];
  vi.stubGlobal('ReactNativeWebView', { postMessage: (s: string) => sent.push(JSON.parse(s)) });
});
afterEach(() => act(closePaywall));

describe('the Premium sheet without an answer', () => {
  it('says that the store isn’t answering, lets a purchase be restored, and still takes a late answer', async () => {
    const ui = await show(<Paywall />);
    act(() => openPaywall());
    m.user!('me');
    await ui.wait(1000);
    expect(ui.text()).toContain('Asking the store');
    await ui.wait(60_000);
    expect(ui.text()).not.toContain('Asking the store');
    expect(ui.text()).toContain('The store isn’t answering.');
    expect(ui.text()).not.toContain('Premium is coming to the store soon');
    expect(ui.find('Restore purchases')?.hasAttribute('disabled')).toBe(false);
    app({ type: 'products', items: [{ id: 'sub', title: 'Premium', price: '4,99 €' }] });
    expect(ui.text()).not.toContain('The store isn’t answering.');
    expect(ui.text()).toContain('4,99 €');
    await ui.close();
  });

  it('lets one buy when only the server is silent, and names the buyer once it answers', async () => {
    const ui = await show(<Paywall />);
    act(() => openPaywall());
    app({ type: 'products', items: [{ id: 'sub', title: 'Premium', price: '4,99 €' }] });
    await ui.wait(60_000);
    ui.tap(/4,99/);
    expect(sent.map((s) => s.type)).toContain('buy');
    await act(async () => m.user!('me'));
    expect(sent).toContainEqual({ type: 'identity', userId: 'me' });
    await ui.close();
  });
});

it('a game’s modes can be had for Dice right there: too few are said, enough unlock them and close the sheet', async () => {
  Object.assign(m, { sold: [{ id: 'modes.palace', category: 'pack_standard', price: 2000 }], dice: 1999 });
  const ui = await show(<Paywall />);
  act(() => openPaywall('palace.modes'));
  await ui.wait(50);
  ui.tap(/^All modes of Palace, to keep2,000/);
  await ui.wait(50);
  expect(ui.text()).toContain('Not enough Dice.');
  expect(unlocked('palace.modes')).toBe(false);
  m.dice = 2100;
  ui.tap(/^All modes of Palace, to keep2,000/);
  await ui.wait(50);
  expect([unlocked('palace.modes'), unlocked('palace.rules'), m.dice, getPaywall().open]).toEqual([true, true, 100, false]);
  // A game that is not sold, and what only Premium has: no price for Dice.
  for (const id of ['kings-cup.rules', 'party.share', undefined] as const) {
    act(() => openPaywall(id));
    await ui.wait(50);
    expect(ui.text()).not.toContain('to keep');
  }
  await ui.close();
});

it('the sheet belongs to the screen it was opened on: it closes when another one shows (swiped back under it)', async () => {
  const ui = await show(<Paywall />);
  act(() => openPaywall());
  fire(document.body as never, 'hashchange');
  expect(getPaywall().open).toBe(false);
  await ui.close();
});
