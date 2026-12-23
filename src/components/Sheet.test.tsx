import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameDefinition } from '../games/types';
import { AppProvider } from '../state/AppState';
import { phone, show } from '../testDom';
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

  it('any other sheet stands over the keyboard, and closes from there instead of jumping back first', async () => {
    const ui = (open: boolean) => (
      <Sheet open={open} onClose={() => {}} title="Name">
        <input />
      </Sheet>
    );
    const s = await show(ui(true));
    type(500);
    await s.wait(50);
    expect(backdrop().style.height).toBe('500px');
    await s.render(ui(false));
    expect(backdrop().style.height).toBe('500px');
    await s.close();
  });
});
