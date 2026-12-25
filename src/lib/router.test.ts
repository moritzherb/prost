import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, Fragment } from 'react';
import { fire, show, type FakeNode } from '../testDom';

/** The veil that fades over a screen when the next one is another page. */
const veiled = () => !!document.querySelector('.slide-veil');

describe('the veil between two screens', () => {
  beforeEach(() => {
    vi.resetModules();
    document.querySelector('.slide-veil')?.remove();
    if (!document.getElementById('root')) {
      const root = document.createElement('div');
      root.setAttribute('id', 'root');
      document.body.appendChild(root);
    }
    vi.stubGlobal('HashChangeEvent', class {});
    const at = (hash: string) => (window.location.hash = hash);
    Object.assign(window.history, { state: null, pushState: (_s: unknown, _t: string, h: string) => at(h), replaceState: (_s: unknown, _t: string, h: string) => at(h) });
    at('');
  });

  it('doesn’t cover home when the Hub opens: the Hub is a layer over it', async () => {
    const { navigate, paths } = await import('./router');
    navigate(paths.hub());
    expect(window.location.hash).toBe('#/hub');
    expect(veiled()).toBe(false);
  });

  it('still covers home when a whole new page opens', async () => {
    const { navigate, paths } = await import('./router');
    navigate(paths.settings);
    expect(veiled()).toBe(true);
  });
});

describe('how far down a screen was', () => {
  it('comes back from a page inside the settings: the list where it was left', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    document.querySelector('.slide-veil')?.remove();
    // The slide tells the app itself which screen is next.
    vi.stubGlobal('HashChangeEvent', class { constructor(public type: string) {} });
    Object.assign(window, { dispatchEvent: (e: Event) => fire(document as unknown as FakeNode, e.type) });
    for (const name of ['HTMLInputElement', 'HTMLTextAreaElement']) vi.stubGlobal(name, class {});
    const { navigate, paths, useRoute } = await import('./router');
    navigate(paths.home);
    // Two that follow the route, as in the app (the screen itself and the rewards): the second one hears
    // of a change when the first has already drawn the next screen, at its top.
    const User = () => createElement('p', null, useRoute().segments.join('/'));
    const ui = await show(createElement(Fragment, null, createElement(User), createElement(User)));
    const scrollTo = (_: number, y: number) => void Object.assign(window, { scrollY: y });
    Object.assign(window, { scrollTo, scrollY: 0 });
    const go = async (path: string) => (navigate(path), await ui.wait(1000));
    await go(paths.settings);
    expect(ui.text()).toContain('settings');
    scrollTo(0, 420);
    await go(`${paths.settings}/home`);
    expect(ui.text()).toContain('settings/home');
    expect(window.scrollY).toBe(0);
    await go(paths.settings);
    expect(window.scrollY).toBe(420);
    // Opened anew they begin at the top.
    await go(paths.profile);
    await go(paths.settings);
    expect(window.scrollY).toBe(0);
    await ui.close();
    vi.useRealTimers();
  });
});
