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
// Without an account until a test says otherwise.
const who = { permanent: false, username: null as string | null };
vi.mock('../net/account', async (real) => {
  const account = await real<typeof import('../net/account')>();
  return { ...account, useAccount: () => ({ ...account.useAccount(), ...who }) };
});
vi.mock('../net/RoomProvider', () => ({ useRoom: () => ({ role: null, code: null }) }));
const { AppProvider } = await import('../state/AppState');
const { closeTop } = await import('../lib/layers');
const { backTo, navigate, paths } = await import('../lib/router');
const { default: Settings } = await import('./Settings');

const at = () => location.hash.replace('#', '');
const saved = (key: string) => JSON.parse(phone.get(`prost:${key}`) ?? 'null');
const box = () => document.body.querySelector('.sheet') as unknown as FakeNode | null;
const boxTitle = () => box()?.querySelector('.sheet-title')?.textContent;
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
  Object.assign(who, { permanent: false, username: null });
  navigate(paths.home);
  navigate(paths.settings);
});

describe.each(['ios', 'android'] as const)('the settings on %s', (os) => {
  it('begin with the profile, which opens it', async () => {
    Object.assign(who, { permanent: true, username: 'ada' });
    const ui = await open(os);
    expect(names(ui.box)[0]).toBe('Ada');
    ui.tap(/^AAda/); // the picture without a photo: the first letter
    expect(at()).toBe(paths.profile);
    expect(backTo(paths.home)).toBe(paths.settings);
    await ui.close();
  });

  it('without an account they begin with making one, in a box; the profile is the row under it', async () => {
    const ui = await open(os);
    expect(names(ui.box).slice(0, 3)).toEqual(['Create account', 'Your profile', 'Account & backup']);
    ui.tap(/^ACreate account/);
    await ui.wait(20);
    expect(at()).toBe(paths.settings);
    expect(boxTitle()).toBe('Account');
    expect(box()!.querySelector('input')!.getAttribute('placeholder')).toBe('E-mail');
    ui.tap('Cancel');
    await ui.wait(400);
    expect(box()).toBeNull();
    ui.tap(/^Your profile/);
    expect(at()).toBe(paths.profile);
    await ui.close();
  });

  it('have every setting, on the first page or one tap further', async () => {
    const ui = await open(os);
    for (const label of ['Account & backup', 'Sounds', 'Vibration', 'Shot-o-Clock', 'Language', 'Home screen', 'Cards', 'Dice, tables & worlds', 'Clean table', 'We know the games', 'prost Premium', 'Friends', 'Invite friends', 'Privacy policy']) expect(names(ui.box), label).toContain(label);
    expect(ui.text()).toContain('Never drink and drive.');
    ui.tap(/^Account & backup/);
    expect(at()).toBe('/settings/account');
    await ui.close();
    const inside = await open(os, 'account');
    for (const label of ['Create an account or sign in', 'Make a backup code', 'Keep my backup up to date', 'Bring in a backup', 'Delete my data on the server']) expect(names(inside.box), label).toContain(label);
    await inside.close();
  });

  it('home screen and Shot-o-Clock open in a box over the settings, like the cards, not on a page of their own', async () => {
    const ui = await open(os);
    for (const [row, labels] of [['Home screen', ['Phone', 'Wallpaper', 'Reset home screen']], ['Shot-o-Clock', ['Shot-o-Clock']]] as const) {
      ui.tap(new RegExp(`^${row}`));
      await ui.wait(20);
      expect(at()).toBe(paths.settings);
      expect(boxTitle()).toBe(row);
      expect(names(box()!)).toEqual(labels);
      ui.tap('Done');
      await ui.wait(400);
      expect(box()).toBeNull();
    }
    await ui.close();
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
    await ui.wait(20);
    expect(boxTitle()).toBe('Home screen');
    ui.tap('Done');
    await ui.wait(400);
    await ui.type('restore');
    expect(names(ui.box)).toContain('prost Premium');
    await ui.type('qqq');
    expect(names(ui.box)).toEqual([]);
    expect(ui.text()).toContain('No results for “qqq”');
    // The phone's back button ends the search first.
    expect(closeTop()).toBe(true);
    await ui.wait(20);
    expect(names(ui.box)[0]).toBe('Create account');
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
    ui.tap(/^Account & backup/);
    await ui.close();
    expect(at()).toBe('/settings/account');
    const inside = await open(os, 'account');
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

  it('its search bar is solid while the screen moves in: there the glass doesn’t blur, and the rows were read through it', () => {
    const rule = /\.page-still \.set-search \.search-pill \{([^}]*)\}/.exec(readFileSync('src/screens/Settings.css', 'utf8'))?.[1];
    expect(rule).toMatch(/[^-]backdrop-filter: none;/);
    expect(rule).toContain('var(--surface)');
  });

  it('stands on the same ground as every other screen, in the dark too: opening it changes no colour', async () => {
    const ui = await open('ios');
    expect(document.documentElement.dataset.page).toBeUndefined();
    await ui.close();
    expect(readFileSync('src/screens/Settings.css', 'utf8')).not.toMatch(/--(bg|surface|ink)\s*:/);
    // (The strip under the clock and the bars round the page.)
    expect(readFileSync('src/screens/Settings.tsx', 'utf8')).not.toContain('setThemeColor');
  });
});
