import { act, createContext, useContext, type Context } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../../state/AppState';
import { fire, phone, show, type FakeNode } from '../../testDom';
import { isClean } from '../../components/GameBar';
import type { View } from './logic';
import whoAmI from './index';

/* The screens alone, for a view as the host sends it; a whole game over a room: roomScreensB.test.tsx. */
let view: View;
let isHost = false;
const sent: unknown[] = [];
vi.mock('../../net/hosted', () => ({ useHosted: () => ({ view, act: (a: unknown) => sent.push(a), isHost, room: { status: 'open' }, waiting: false }) }));
vi.mock('../../net/RoomProvider', () => {
  const Room: Context<object> = createContext<object>({ members: [] });
  return { useRoom: () => useContext(Room) };
});
const { default: WhoAmI } = await import('./WhoAmI');

const seats = ['Lena', 'Tom', 'Mia'].map((name, i) => ({ id: `m${i}`, name, avatar: '🙂', color: '#d33' }));
const at = (over: Partial<View> = {}): View => ({ phase: 'write', seats, me: 1, writesFor: 2, wrote: [false, false, false], mine: null, names: [null, null, null], guessed: [false, false, false], ...over });
const names = (over: Partial<View> = {}) => at({ phase: 'guess', names: ['Elvis', null, 'Batman'], ...over });
const open = (v: View, host = false) => {
  view = v;
  isHost = host;
  return show(<AppProvider><WhoAmI /></AppProvider>);
};
type Screen = Awaited<ReturnType<typeof open>>;
const foot = (s: Screen) => s.box.querySelector('.sticky-action')!.querySelectorAll('button').map((b) => b.textContent);

beforeEach(() => {
  phone.clear();
  sent.length = 0;
});
afterEach(() => vi.restoreAllMocks());

describe('Who am I?, writing a name', () => {
  it('the note stands in the middle of the screen; nothing scrolls, and only the note makes way for a keyboard that would cover it', async () => {
    const s = await open(at());
    const field = s.box.querySelector('input')!;
    expect(field.closest('.who-ask')!.hasAttribute('data-lift')).toBe(true);
    expect(field.closest('.who-write')!.hasAttribute('data-still')).toBe(true);
    expect(field.closest('.who-ask')!.textContent).toContain('Who is Mia?');
    expect([field.getAttribute('enterkeyhint') ?? field.getAttribute('enterKeyHint')]).toEqual(['done']);
    // The phone doesn't make another word of a name.
    expect(field.getAttribute('autocorrect') ?? field.getAttribute('autoCorrect')).toBe('off');
    await s.close();
  });

  it('the example is another one every time, stands in the note and goes once something is written', async () => {
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      const s = await open(at());
      seen.push(s.box.querySelector('.who-eg')!.textContent);
      await s.close();
    }
    for (const [i, x] of seen.entries()) {
      expect(x).toMatch(/^e\.g\. ./);
      if (i) expect(x).not.toBe(seen[i - 1]);
    }
    const s = await open(at({ mine: 'Elvis' }));
    expect(s.box.querySelectorAll('.who-eg').length).toBe(0);
    await s.close();
  });
});

describe('Who am I?, the names', () => {
  it('says nothing twice: no heading with the game’s name under the bar, no rule that the rules button has', async () => {
    const s = await open(names());
    expect(s.box.querySelectorAll('.bd-head').length).toBe(0);
    expect(s.box.textContent).not.toContain('Take turns');
    await s.close();
  });

  it('keeps every button’s place when somebody has guessed, so the names over them don’t move', async () => {
    for (const host of [false, true]) {
      const before = await open(names(), host);
      const was = foot(before);
      await before.close();
      const after = await open(names({ guessed: [false, true, false], names: ['Elvis', 'Napoleon', 'Batman'] }), host);
      expect(foot(after)).toEqual(['Waiting for the others…', ...was.slice(1)]);
      expect(after.find('Waiting for the others…')!.hasAttribute('disabled')).toBe(true);
      await after.close();
    }
  });

  it('two taps in a row on “I guessed it” ask once and tell the host nothing yet', async () => {
    const s = await open(names());
    s.tap('I guessed it');
    s.tap('I guessed it');
    expect((document.body as unknown as FakeNode).querySelectorAll('.os-alert-btn')).toHaveLength(2);
    expect(sent).toEqual([]);
    act(() => fire((document.body as unknown as FakeNode).querySelector('.os-alert-btn.danger')!, 'click'));
    expect(sent).toEqual([{ k: 'guessed' }]);
    await s.close();
  });
});

it('Who am I? looks the same on a phone with the clean table on: it has nothing to clear away', () => {
  expect(isClean(whoAmI, true)).toBe(false);
});
