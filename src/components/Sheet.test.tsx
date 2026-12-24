import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameDefinition } from '../games/types';
import { AppProvider } from '../state/AppState';
import { fire, phone, show, type FakeNode } from '../testDom';
import CrewSheet from './CrewSheet';
import Sheet from './Sheet';

/** The phone's keyboard: up, it leaves 500 of the window's 844 px. */
const keyboard = { height: 844, offsetTop: 0, on: new Set<() => void>(), addEventListener: (_: string, fn: () => void) => void keyboard.on.add(fn), removeEventListener: (_: string, fn: () => void) => void keyboard.on.delete(fn) };
const type = (height: number) => {
  keyboard.height = height;
  for (const fn of [...keyboard.on]) fn();
};

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  Object.assign(window, { innerHeight: 844, visualViewport: keyboard });
  keyboard.height = 844;
});
afterEach(() => {
  delete (window as { visualViewport?: unknown }).visualViewport;
  vi.useRealTimers();
});

const backdrop = () => (document.body as unknown as { all: () => { className: string; style: CSSStyleDeclaration }[] }).all().find((n) => /sheet-backdrop/.test(n.className))!;

describe('a sheet and the keyboard', () => {
  it('the crew sheet stays where it is when the keyboard comes', async () => {
    const s = await show(
      <AppProvider>
        <CrewSheet game={{ id: 'bus-driver', minPlayers: 2 } as GameDefinition} open onClose={() => {}} />
      </AppProvider>,
    );
    type(500);
    await s.wait(50);
    expect(backdrop().style.height || '').toBe('');
    expect(backdrop().style.top || '').toBe('');
    await s.close();
  });

  it('so does any other sheet, and it closes from there', async () => {
    const ui = (open: boolean) => (
      <Sheet open={open} onClose={() => {}} title="Name">
        <input />
      </Sheet>
    );
    const s = await show(ui(true));
    type(500);
    await s.wait(50);
    for (const place of ['top', 'height', 'bottom'] as const) expect(backdrop().style[place] || '').toBe('');
    await s.render(ui(false));
    expect(backdrop().style.top || '').toBe('');
    await s.close();
  });

  it('can’t be pulled down while someone writes in it', async () => {
    const onClose = vi.fn();
    const s = await show(
      <Sheet open onClose={onClose} title="Name">
        <input />
      </Sheet>,
    );
    const pull = () => {
      const title = (document.body as unknown as FakeNode).querySelector('.sheet-title')!;
      fire(title, 'touchstart', { touches: [{ clientX: 100, clientY: 100 }] });
      for (const y of [120, 200, 400]) fire(title, 'touchmove', { touches: [{ clientX: 100, clientY: y }] });
      fire(title, 'touchend', { touches: [] });
    };
    document.documentElement.classList.add('kb-open');
    pull();
    expect(onClose).not.toHaveBeenCalled();
    document.documentElement.classList.remove('kb-open');
    pull();
    expect(onClose).toHaveBeenCalled();
    await s.close();
  });
});

describe('a tap outside a sheet', () => {
  const sheet = async () => {
    const onClose = vi.fn();
    const s = await show(
      <Sheet open onClose={onClose} title="Which colour?">
        <button type="button">Red</button>
      </Sheet>,
    );
    return { s, onClose, outside: backdrop() as unknown as FakeNode };
  };

  // A card in the hand acts when the finger lifts; the browser's click comes after that and lands on
  // what lies there by then: the backdrop of the sheet the tap has just opened.
  it('closes it, but not the end of the very tap that opened it', async () => {
    const { s, onClose, outside } = await sheet();
    fire(outside, 'click');
    expect(onClose).not.toHaveBeenCalled();
    fire(outside, 'pointerdown');
    fire(outside, 'click');
    expect(onClose).toHaveBeenCalledTimes(1);
    await s.close();
  });

  it('does not close it when the finger went down on the sheet itself', async () => {
    const { s, onClose, outside } = await sheet();
    fire(s.find('Red')!, 'pointerdown');
    fire(outside, 'click');
    expect(onClose).not.toHaveBeenCalled();
    await s.close();
  });
});
