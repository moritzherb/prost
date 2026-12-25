import { readFileSync } from 'node:fs';
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { phone, show, type FakeNode } from '../testDom';

/* The settings, laid out like the phone's own: an iPhone's or an Android phone's. */
vi.stubGlobal('HashChangeEvent', class { constructor(public type: string) {} });
const to = (state: string | null, _: string, hash: string) => void ((location.hash = hash), Object.assign(history, { state }));
vi.stubGlobal('history', { state: null, pushState: to, replaceState: to, back() {} });
// Which elements the keyboard comes up for (lib/keyboard.ts).
for (const [name, tag] of [['HTMLInputElement', 'input'], ['HTMLTextAreaElement', 'textarea']]) vi.stubGlobal(name, class { static [Symbol.hasInstance] = (n: FakeNode) => n?.localName === tag; });
vi.mock('../net/cloud', async (real) => ({ ...(await real<object>()), cloudOn: true }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => ({ role: null, code: null }) }));
const { AppProvider } = await import('../state/AppState');
const { closeTop } = await import('../lib/layers');
const { backTo, navigate, paths } = await import('../lib/router');
const { default: Settings } = await import('./Settings');

const at = () => location.hash.replace('#', '');
const saved = (key: string) => JSON.parse(phone.get(`prost:${key}`) ?? 'null');
const names = (box: FakeNode) => box.querySelectorAll('.setting-label').map((n) => n.textContent);

async function open(os: 'ios' | 'android', page?: string, lang = 'en') {
  vi.stubGlobal('navigator', { language: lang, userAgent: '' });
  phone.set('prost:settings', JSON.stringify({ phone: os }));
  const ui = await show(<AppProvider><Settings page={page} /></AppProvider>);
  const field = () => ui.box.querySelector('input')!;
  const type = async (text: string) => {
    const props = Object.entries(field()).find(([k]) => k.startsWith('__reactProps'))![1] as { onChange: (e: unknown) => void };
    await act(async () => props.onChange({ target: { value: text } }));
  };
  return { ...ui, field, type, row: (label: string) => ui.box.querySelectorAll('.setting-row').find((r) => r.querySelector('.setting-label')?.textContent === label) };
}

beforeEach(() => {
  vi.useFakeTimers();
  phone.clear();
  phone.set('prost:me', JSON.stringify({ clientId: 'me', name: 'Ada', avatar: '🙂', color: '#ffd23f' }));
  document.body.textContent = '';
  navigate(paths.home);
  navigate(paths.settings);
});

describe.each(['ios', 'android'] as const)('the settings on %s', (os) => {
  it('begin with the profile, which opens it', async () => {
    const ui = await open(os);
    expect(names(ui.box)[0]).toBe('Ada');
    ui.tap(/^AAda/); // the picture without a photo: the first letter
    expect(at()).toBe(paths.profile);
    expect(backTo(paths.home)).toBe(paths.settings);
    await ui.close();
  });

  it('have every setting, on the first page or one tap further', async () => {
    const ui = await open(os);
    for (const label of ['Account & backup', 'Sounds', 'Vibration', 'Shot-o-Clock', 'Language', 'Home screen', 'Cards', 'Dice, tables & worlds', 'Clean table', 'We know the games', 'prost Premium', 'Friends', 'Invite friends', 'Privacy policy']) expect(names(ui.box), label).toContain(label);
    expect(ui.text()).toContain('Never drink and drive.');
    ui.tap(/^Home screen/);
    expect(at()).toBe('/settings/home');
    await ui.close();

    const pages: Record<string, string[]> = {
      home: ['Wallpaper', 'Reset home screen'],
      shot: ['Shot-o-Clock'],
      account: ['Create an account or sign in', 'Make a backup code', 'Keep my backup up to date', 'Bring in a backup', 'Delete my data on the server'],
    };
    for (const [page, labels] of Object.entries(pages)) {
      const inside = await open(os, page);
      for (const label of labels) expect(names(inside.box), label).toContain(label);
      await inside.close();
    }
  });

  it('switch things on and off, also from a search', async () => {
    const ui = await open(os);
    ui.tap(/^Sounds/);
    expect(saved('settings').sound).toBe(false);
    await ui.type('vibr');
    expect(names(ui.box)).toEqual(['Vibration']);
    ui.tap(/^Vibration/);
    expect(saved('settings').haptics).toBe(false);
    expect(ui.row('Vibration')!.getAttribute('aria-checked')).toBe('false');
    await ui.close();
  });

  it('are found by name, by what they do, and inside their page', async () => {
    const ui = await open(os);
    await ui.type('wall');
    expect(names(ui.box)).toEqual(['Wallpaper', 'Home screen']);
    ui.tap(/^Wallpaper/);
    expect(at()).toBe('/settings/home');
    await ui.type('restore');
    expect(names(ui.box)).toContain('prost Premium');
    await ui.type('qqq');
    expect(names(ui.box)).toEqual([]);
    expect(ui.text()).toContain('No results for “qqq”');
    // The phone's back button ends the search first.
    expect(closeTop()).toBe(true);
    await ui.wait(20);
    expect(names(ui.box)[0]).toBe('Ada');
    expect(closeTop()).toBe(false);
    await ui.close();
  });

  it('are found in German too', async () => {
    const ui = await open(os, undefined, 'de-DE');
    await ui.type('hinterg');
    expect(names(ui.box)[0]).toBe('Hintergrund');
    await ui.close();
  });

  it('a page inside leads back to them, and they lead back to where they were opened', async () => {
    navigate(paths.hub('friends'));
    navigate(paths.settings, paths.hub('friends'));
    const ui = await open(os);
    ui.tap(/^Shot-o-Clock/);
    await ui.close();
    expect(at()).toBe('/settings/shot');
    const inside = await open(os, 'shot');
    inside.tap('Back');
    expect(at()).toBe(paths.settings);
    expect(backTo(paths.home)).toBe(paths.hub('friends'));
    await inside.close();
  });
});

describe('each phone’s own way', () => {
  it('an iPhone shows the value at the right with an arrow, and no line under it', async () => {
    const ui = await open('ios');
    const row = ui.row('Language')!;
    expect(row.querySelector('.setting-value')!.textContent).toBe('English');
    expect(row.querySelector('.look-chevron')).toBeTruthy();
    expect(row.querySelector('.setting-hint')).toBeNull();
    expect(ui.row('Shot-o-Clock')!.querySelector('.setting-value')!.textContent).toBe('Off');
    await ui.close();
  });

  it('Android shows it in the line under the name, without an arrow', async () => {
    const ui = await open('android');
    const row = ui.row('Language')!;
    expect(row.querySelector('.setting-hint')!.textContent).toBe('English');
    expect(row.querySelector('.setting-value')).toBeNull();
    expect(row.querySelector('.look-chevron')).toBeNull();
    expect(ui.row('Privacy policy')!.querySelector('.setting-hint')!.textContent).toBe('Privacy, Terms of use, Imprint');
    await ui.close();
  });

  it('the search is at the bottom on an iPhone, in the bar on top on Android; only the keyboard moves it', async () => {
    for (const os of ['ios', 'android'] as const) {
      const ui = await open(os);
      const bar = ui.field().closest('.set-search')!;
      expect(bar.hasAttribute('data-lift')).toBe(true);
      expect(ui.field().closest('.search-pill')).not.toBeNull();
      expect(!!bar.closest('.screen-head')).toBe(os === 'android');
      await ui.close();
    }
  });

  it('only this page is black on an iPhone in the dark, as its settings are', async () => {
    const ui = await open('ios');
    expect(document.documentElement.dataset.page).toBe('settings');
    await ui.close();
    expect(document.documentElement.dataset.page).toBeUndefined();
    const css = readFileSync('src/screens/Settings.css', 'utf8');
    expect(css).toMatch(/prefers-color-scheme: dark\) \{\s*html\[data-look='pop'\]\[data-os='ios'\]\[data-page='settings'\][^{]*\{\s*--bg: #000000;/);
  });
});
