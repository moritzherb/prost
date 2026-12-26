import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, Fragment } from 'react';
import { fire, FakeNode, show } from '../testDom';

/** The page before and after, two still copies that lie over it while one makes way for the other. */
const copies = () => (document.querySelectorAll('.page-still') as unknown as FakeNode[]).map((c) => c.textContent);

/** A page whose text is the screen it shows, following the address. */
function page() {
  document.querySelector('.page-turn')?.remove();
  let root = document.getElementById('root') as unknown as FakeNode;
  if (!root) {
    root = document.createElement('div') as unknown as FakeNode;
    root.setAttribute('id', 'root');
    document.body.appendChild(root as unknown as Node);
  }
  root.textContent = 'home';
  vi.stubGlobal('HashChangeEvent', class { constructor(public type: string) {} });
  for (const name of ['HTMLInputElement', 'HTMLTextAreaElement']) vi.stubGlobal(name, class {});
  Object.assign(window, { dispatchEvent: (e: Event) => (e.type === 'hashchange' && (root.textContent = window.location.hash), true) });
  const at = (hash: string) => (window.location.hash = hash);
  Object.assign(window.history, { state: null, pushState: (_s: unknown, _t: string, h: string) => at(h), replaceState: (_s: unknown, _t: string, h: string) => at(h) });
  at('');
  return root;
}

describe('from one screen to the next', () => {
  let root: FakeNode;
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    root = page();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('leaves home alone when the Hub opens: the Hub is a layer over it', async () => {
    const { navigate, paths } = await import('./router');
    navigate(paths.hub());
    expect(window.location.hash).toBe('#/hub');
    expect(copies()).toEqual([]);
  });

  it('moves over from home when a whole new page opens', async () => {
    const { navigate, paths } = await import('./router');
    navigate(paths.settings);
    expect(copies()).toHaveLength(1);
  });

  it('never shows an empty screen: the old one stays until the next one, finished, is moved in', async () => {
    const { navigate, paths } = await import('./router');
    navigate(paths.settings);
    vi.advanceTimersByTime(1000);
    navigate(paths.hub('friends'));
    // The next one is on the page at once, the old one still over it.
    expect(root.textContent).toBe('#/hub/friends');
    expect(copies()).toEqual(['#/settings']);
    vi.advanceTimersByTime(100);
    expect(copies()).toEqual(['#/settings', '#/hub/friends']);
    vi.advanceTimersByTime(1000);
    expect(copies()).toEqual([]);
  });

  it('comes in from the right, and goes back out to the right', async () => {
    const runs: string[] = [];
    vi.spyOn(FakeNode.prototype, 'animate').mockImplementation(function (this: FakeNode, ...a: unknown[]) {
      const [from, to] = a[0] as { transform?: string }[];
      if (from.transform) runs.push(`${this.textContent} ${from.transform} > ${to.transform}`);
      return { cancel() {}, finished: Promise.resolve() };
    });
    const { navigate, paths } = await import('./router');
    navigate(paths.settings);
    vi.advanceTimersByTime(1000);
    runs.length = 0;
    navigate(paths.hub('friends'));
    vi.advanceTimersByTime(1000);
    expect(runs).toEqual(['#/hub/friends translateX(100%) > none', '#/settings none > translateX(-30%)']);
    runs.length = 0;
    navigate(paths.settings);
    vi.advanceTimersByTime(1000);
    expect(runs).toEqual(['#/hub/friends none > translateX(100%)', '#/settings translateX(-30%) > none']);
  });

  it('moves on the phone’s animator, never by a script’s frames (30 a second in Low Power Mode, none while a screen is built)', async () => {
    const { navigate, paths } = await import('./router');
    navigate(paths.settings);
    vi.advanceTimersByTime(1000);
    navigate(paths.profile);
    const next = () => document.querySelectorAll('.page-still')[1] as unknown as FakeNode | undefined;
    const seen = new Set<unknown>();
    for (let t = 0; t < 1000; t += 8) (vi.advanceTimersByTime(8), next() && seen.add(next()!.style.transform));
    // Its own style only says where it begins and where it ends.
    expect([...seen]).toEqual(['translateX(100%)', 'none']);
    expect(copies()).toEqual([]);
  });

  it('out of its icon: not to be seen until it moves (it stood there small, went away and came back)', async () => {
    const { navigate, paths } = await import('./router');
    let moving = false;
    vi.spyOn(FakeNode.prototype, 'animate').mockImplementation(() => ((moving = true), { cancel() {}, finished: Promise.resolve() }));
    navigate(paths.settings);
    const waiting: number[] = [];
    for (let t = 0; t < 1000 && !moving; t += 8) {
      vi.advanceTimersByTime(8);
      const next = document.querySelectorAll('.page-still')[1] as unknown as FakeNode | undefined;
      if (next && !moving) waiting.push(Number(next.style.opacity));
    }
    expect(moving).toBe(true);
    expect(waiting.length).toBeGreaterThan(0);
    // (Not 0: a phone doesn't draw what can't be seen at all, and it has to be drawn before it moves.)
    expect(Math.max(...waiting)).toBeLessThan(0.02);
    expect(Math.min(...waiting)).toBeGreaterThan(0);
  });

  it('is over at once when the next step comes, from the screen it was going to', async () => {
    const { navigate, paths } = await import('./router');
    navigate(paths.settings);
    vi.advanceTimersByTime(150);
    navigate(paths.profile);
    expect(copies()).toEqual(['#/settings']);
    vi.advanceTimersByTime(1000);
    expect(copies()).toEqual([]);
    expect(root.textContent).toBe('#/profile');
  });
});

describe('how far down a screen was', () => {
  it('comes back from a page inside the settings: the list where it was left', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    document.querySelector('.page-turn')?.remove();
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
    // Back from another screen opened there as well.
    await go(paths.profile);
    expect(window.scrollY).toBe(0);
    await go(paths.settings);
    expect(window.scrollY).toBe(420);
    // Opened anew they begin at the top.
    await go(paths.home);
    await go(paths.settings);
    expect(window.scrollY).toBe(0);
    await ui.close();
    vi.useRealTimers();
  });
});
