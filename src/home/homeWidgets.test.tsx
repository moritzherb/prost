import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, fire, show } from '../testDom';

/* Reorganizing the home screen (home/useHomeEdit.ts) and its widgets. */
const m = vi.hoisted(() => ({ phone: 'ios' as 'ios' | 'android' }));
vi.mock('../state/AppState', async (real) => ({ ...(await real<object>()), useApp: () => ({ players: [], settings: { phone: m.phone } }) }));
// (A build with a server: stories come from there.)
vi.mock('../net/cloud', async (real) => ({ ...(await real<object>()), cloudOn: true }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => ({ status: 'idle', code: null, members: [] }) }));
Object.assign(document, { getElementById: () => ({}) });
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
// The copy that follows the finger: not the point here.
Object.assign(FakeNode.prototype, { cloneNode: () => document.createElement('div'), append() {}, remove() {}, getAnimations: () => [] });
const { default: PopHome } = await import('./PopHome');

type Ui = Awaited<ReturnType<typeof show>>;
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
const on = (ui: Ui, what: string) => ui.box.querySelector(what) !== null;
const at = (x = 200, y = 300) => ({ button: 0, pointerType: 'touch', clientX: x, clientY: y });
/** In the windows over the home screen too. */
const all = (what: string) => (document.body as unknown as FakeNode).querySelectorAll(what);
const press = (n: FakeNode | null) => act(() => void fire(n!, 'click'));
/** A finger rests on `what`, and is lifted again (the click a phone makes of it comes too). */
async function hold(ui: Ui, what: string, ms = 600) {
  // (The stand-in page doesn't fill these in by itself.)
  ui.box.querySelectorAll('.os-widget').forEach((w) => (w.dataset.id = w.getAttribute('data-id')!));
  const el = ui.box.querySelector(what)!;
  act(() => void fire(el, 'pointerdown', at()));
  await ui.wait(ms);
  act(() => void fire(el, 'pointerup', at()));
  press(el);
}
const start = async (phone: 'ios' | 'android') => {
  m.phone = phone;
  const ui = await show(<PopHome />);
  await ui.wait(800);
  return ui;
};
const widgets = (ui: Ui) => ui.box.querySelectorAll('.os-widget').map((w) => w.getAttribute('data-id'));

describe('holding the home screen itself', () => {
  for (const [phone, empty] of [
    ['ios', '.sb-page'],
    ['ios', '.sb-dots-bar'],
    ['android', '.la-glance'],
    ['android', '.la-grid'],
  ] as const)
    it(`${phone}, ${empty}: the apps can be moved, until a tap there`, async () => {
      const ui = await start(phone);
      await hold(ui, empty);
      expect(on(ui, '.editing')).toBe(true);
      await hold(ui, phone === 'ios' ? '.sb-page' : empty, 60);
      expect(on(ui, '.editing')).toBe(false);
      await ui.close();
    });

  it('not for a tap, a swipe, the dock or the App Library', async () => {
    const ui = await start('ios');
    await hold(ui, '.sb-page', 200);
    expect(on(ui, '.editing')).toBe(false);
    const page = ui.box.querySelector('.sb-page')!;
    act(() => void fire(page, 'pointerdown', at()));
    act(() => void fire(page, 'pointermove', at(180)));
    await ui.wait(600);
    act(() => void fire(page, 'pointerup', at(180)));
    expect(on(ui, '.editing')).toBe(false);
    await hold(ui, '.sb-dock');
    await hold(ui, '.sb-library');
    expect(on(ui, '.editing')).toBe(false);
    await ui.close();
  });

  it('on a widget: that one is held, and doesn’t open', async () => {
    const ui = await start('ios');
    await hold(ui, '.w-crew');
    expect(on(ui, '.editing')).toBe(true);
    expect(on(ui, '.crew-sheet')).toBe(false);
    await ui.close();
  });
});

describe('the widgets', () => {
  for (const phone of ['ios', 'android'] as const)
    it(`${phone}: the minus takes one off, the plus beside Done brings it back, both stay so`, async () => {
      let ui = await start(phone);
      expect(widgets(ui)).toEqual(['w:crew', 'w:last']);
      await hold(ui, phone === 'ios' ? '.sb-page' : '.la-glance');
      press(ui.box.querySelector('.os-widget')!.querySelector('.app-x'));
      ui.tap('Remove');
      expect(widgets(ui)).toEqual(['w:last']);
      await ui.close();

      ui = await start(phone);
      expect(widgets(ui)).toEqual(['w:last']);
      await hold(ui, phone === 'ios' ? '.sb-page' : '.la-glance');
      ui.tap('Add widget');
      // Only what isn't there yet.
      expect(all('.widget-pick').map((b) => b.getAttribute('aria-label'))).toEqual(['Crew', 'Stories', 'Album']);
      ui.tap('Crew');
      await ui.wait(400);
      expect(widgets(ui).sort()).toEqual(['w:crew', 'w:last']);
      // Still at it, as on an iPhone.
      expect(on(ui, '.editing')).toBe(true);
      ui.tap('Done');
      expect(on(ui, '.editing')).toBe(false);
      await ui.close();
    });
});

describe('an album', () => {
  const field = () => all('.add-player-input')[0];
  const pick = (name: string) => press(all('.album-game').find((b) => b.getAttribute('aria-label') === name)!);

  it('is added with the plus, gets a name and at most four games, and keeps them', async () => {
    let ui = await start('ios');
    await hold(ui, '.sb-page');
    ui.tap('Add widget');
    ui.tap('Album');
    // An empty album is of no use: its window opens at once.
    expect(field()).toBeTruthy();
    expect(field().closest('.album-sheet')!.hasAttribute('data-still')).toBe(true);
    const change = Object.entries(field()).find(([k]) => k.startsWith('__reactProps'))![1] as { onChange: (e: unknown) => void };
    act(() => change.onChange({ target: { value: 'Friday' } }));
    for (const g of ['Kings Cup', 'War', 'Pairs', 'Speed', 'Pub Quiz']) pick(g);
    expect(all('.album-game').filter((b) => b.getAttribute('aria-pressed') === 'true').length).toBe(4);
    await ui.close();

    ui = await start('ios');
    expect(widgets(ui)).toContain('w:album-1');
    const album = ui.box.querySelector('.w-album')!;
    expect(album.getAttribute('aria-label')).toBe('Friday');
    expect(album.querySelectorAll('.app').map((a) => a.getAttribute('aria-label'))).toEqual(['Kings Cup', 'War', 'Pairs', 'Speed']);
    // Copies, as in the App Library: the games themselves stay where they are.
    expect(ui.box.querySelectorAll('.os-grid.movable').flatMap((g) => g.querySelectorAll('.app')).filter((a) => a.getAttribute('data-id') === 'kings-cup').length).toBe(1);
    await ui.close();
  });

  it('taken along like the other widgets, a tap on it while they wiggle opens its window', async () => {
    localStorage.setItem('prost:home-widgets-ios', JSON.stringify([{ id: 'w:album-1', name: 'Friday', apps: ['war'] }]));
    const ui = await start('ios');
    expect(widgets(ui)).toEqual(['w:album-1']);
    await hold(ui, '.w-album');
    expect(field()).toBeFalsy();
    press(ui.box.querySelector('.w-album'));
    expect(field().value).toBe('Friday');
    await ui.close();
  });
});
