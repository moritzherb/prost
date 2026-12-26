import { FakeNode, fire, show } from '../testDom';
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ phone: 'ios' as 'ios' | 'android' }));
vi.stubGlobal('__PROST_NATIVE__', { platform: 'android', version: '1.0.0', storeSafe: true });
vi.mock('../state/AppState', async (real) => ({ ...(await real<object>()), useApp: () => ({ players: [], settings: { phone: m.phone } }) }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => ({ status: 'idle', code: null, members: [] }) }));
// The start-up screen still there: home skips its zoom.
Object.assign(document, { getElementById: () => ({}) });
// The copy of the icon that follows the finger: not the point here.
Object.assign(FakeNode.prototype, { cloneNode: () => document.createElement('div'), append() {}, remove() {}, getAnimations: () => [] });
const { default: PopHome } = await import('./PopHome');

let posted: string[] = [];
/** The Android back button (the iPhone's look can be picked on any phone). */
const back = () => act(() => (window as never as { __prostNative: (m: object) => void }).__prostNative({ type: 'back' }));

beforeEach(() => {
  vi.useFakeTimers();
  posted = [];
  vi.stubGlobal('ReactNativeWebView', { postMessage: (s: string) => posted.push(s) });
});
const on = (ui: { box: FakeNode }, what: string) => ui.box.querySelector(what) !== null;
const left = () => posted.includes('{"type":"exit"}');

describe('the back button on the home screen', () => {
  it('closes an open category of the App Library, then leaves the app', async () => {
    m.phone = 'ios';
    const ui = await show(<PopHome />);
    await ui.wait(800);
    ui.tap(/All games/);
    expect(on(ui, '.sb-folder')).toBe(true);
    back();
    await ui.wait(300);
    expect(on(ui, '.sb-folder')).toBe(false);
    expect(left()).toBe(false);
    back();
    expect(left()).toBe(true);
    await ui.close();
  });

  it('cancels taking a game off, then ends moving the apps, then leaves the app', async () => {
    m.phone = 'ios';
    const ui = await show(<PopHome />);
    const app = ui.box.querySelectorAll('.app').find((a) => a.hasAttribute('data-id'))!;
    app.dataset.id = app.getAttribute('data-id')!;
    const real = FakeNode.prototype.closest;
    const closest = vi.spyOn(FakeNode.prototype, 'closest').mockImplementation(function (this: FakeNode, sel) {
      return sel.includes('[data-id]') ? app : real.call(this, sel);
    });
    fire(app, 'pointerdown', { button: 0, pointerType: 'touch', clientX: 20, clientY: 200 });
    await ui.wait(600);
    fire(app, 'pointercancel');
    expect(on(ui, '.editing')).toBe(true);
    fire(app.querySelector('.app-x')!, 'click');
    closest.mockRestore();
    expect(ui.text()).toContain('It stays in the App Library');
    back();
    expect(ui.text()).not.toContain('It stays in the App Library');
    expect(on(ui, '.editing')).toBe(true);
    back();
    expect(on(ui, '.editing')).toBe(false);
    expect(left()).toBe(false);
    back();
    expect(left()).toBe(true);
    await ui.close();
  });

  it('stops the shuffle instead of leaving the app', async () => {
    m.phone = 'ios';
    const ui = await show(<PopHome />);
    ui.tap('Shuffle');
    expect(ui.text()).toContain('Picking your game');
    back();
    expect(ui.text()).not.toContain('Picking your game');
    await ui.wait(3000);
    expect(location.hash).toBe('');
    expect(left()).toBe(false);
    await ui.close();
  });

  it('puts away the menu of a held game, then the drawer under it', async () => {
    m.phone = 'android';
    const ui = await show(<PopHome />);
    ui.tap(/Search games/);
    const app = ui.box.querySelector('.la-drawer')!.querySelectorAll('.app').find((a) => a.hasAttribute('data-id'))!;
    app.dataset.id = app.getAttribute('data-id')!;
    const closest = vi.spyOn(FakeNode.prototype, 'closest').mockImplementation((sel) => (sel === '.app[data-id]' ? app : null));
    fire(app, 'pointerdown', { button: 0, pointerType: 'touch', clientX: 20, clientY: 200 });
    await ui.wait(500);
    closest.mockRestore();
    expect(on(ui, '.la-menu')).toBe(true);
    back();
    await ui.wait(300);
    expect(on(ui, '.la-menu')).toBe(false);
    expect(on(ui, '.la-drawer')).toBe(true);
    back();
    await ui.wait(300);
    expect(on(ui, '.la-drawer')).toBe(false);
    expect(left()).toBe(false);
    await ui.close();
  });
});
