import { readdirSync, readFileSync } from 'node:fs';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fire, show, type FakeNode } from '../testDom';

/* One search bar: the home screen's, the App Library's and the drawer's are the settings' own (components/SearchPill.tsx). */
const m = vi.hoisted(() => ({ phone: 'ios' as 'ios' | 'android' }));
vi.mock('../state/AppState', async (real) => ({ ...(await real<object>()), useApp: () => ({ players: [], settings: { phone: m.phone } }) }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => ({ status: 'idle', code: null, members: [] }) }));
Object.assign(document, { getElementById: () => ({}) });
vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '', opacity: '1', transform: 'none', backgroundColor: 'rgb(0, 0, 0)', backgroundImage: 'none', rowGap: '14px', paddingBottom: '54px' }));
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
const { default: PopHome } = await import('./PopHome');
const { default: Search } = await import('./Search');

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const press = (n: FakeNode | null) => act(() => void fire(n!, 'click'));
/** Writing in a bar: it narrows, and a cross in it empties it again. */
async function writes(box: FakeNode, at: string) {
  const place = box.querySelector(at)!;
  const field = () => place.querySelector('.search-pill')!.querySelector('input')!;
  const props = () => Object.entries(field()).find(([k]) => k.startsWith('__reactProps'))![1] as { value: string; onChange: (e: unknown) => void };
  expect(place.querySelector('.search-x')).toBeNull();
  await act(async () => props().onChange({ target: { value: 'king' } }));
  expect(props().value).toBe('king');
  const cross = place.querySelector('.search-x')!;
  // Pressed, it doesn't take the field its focus: the keyboard stays.
  const down = vi.fn();
  act(() => void fire(cross, 'mousedown', { preventDefault: down }));
  expect(down).toHaveBeenCalled();
  press(cross);
  expect(props().value).toBe('');
}

it('iPhone: the home screen’s search and the App Library’s have the settings’ bar', async () => {
  m.phone = 'ios';
  const home = await show(<PopHome />);
  // Pulled down with the finger, and the library's own at rest.
  expect(home.box.querySelector('.sb-peek')!.querySelector('.search-pill')).not.toBeNull();
  const library = home.box.querySelector('.sb-lib-search')!;
  expect(library.matches('.search-pill')).toBe(true);
  press(library);
  await writes(home.box, '.lib-search');
  await home.close();

  const search = await show(<Search suggestions={[]} onClose={() => {}} />);
  await writes(search.box, '.os-search');
  await search.close();
});

it('Android: the home screen’s bar and the drawer’s are the settings’, the house stands at its end', async () => {
  m.phone = 'android';
  const { box, close } = await show(<PopHome />);
  const bar = box.querySelector('.la-search')!;
  expect(bar.matches('.search-pill')).toBe(true);
  expect(bar.querySelectorAll('button').map((b) => b.className)).toEqual(['la-search-go', 'la-mark']);
  press(bar.querySelector('.la-search-go'));
  await writes(box, '.la-drawer');
  await close();
});

it('none of them brings a look of its own', () => {
  const css = ['styles/global.css', 'styles/pop.css', 'styles/apple.css', 'styles/material.css', 'screens/Settings.css'].map((f) => readFileSync(`src/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
  const own = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, to, what]) => /\.(os-search-field|lib-search-field|sb-lib-search|la-drawer-search|set-search)(?![\w-])/.test(to) && /(^|[;\s])(background|border-radius|box-shadow|height|font|font-size|color):/.test(what));
  expect(own.map(([, to]) => to.trim())).toEqual([]);
});

it('no search anywhere in the app has another bar', () => {
  const fields = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx')).flatMap((f) => [...readFileSync(`src/${f}`, 'utf8').matchAll(/<input\b[\s\S]{0,600}?\/>/g)].filter(([tag]) => /t\('Search/.test(tag)).map(() => f));
  expect(fields).toEqual([]);
});
