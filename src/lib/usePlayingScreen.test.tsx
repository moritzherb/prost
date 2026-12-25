import { act, useRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { show } from '../testDom';
import { usePageScrolls } from './usePlayingScreen';

function Page() {
  const ref = useRef<HTMLDivElement>(null);
  return <div ref={ref}>{usePageScrolls(ref) ? 'button held at the bottom' : 'fits'}</div>;
}

afterEach(() => {
  document.documentElement.classList.remove('kb-open');
  vi.unstubAllGlobals();
});

it('a screen that grew while someone wrote on it is seen to scroll once the keyboard is gone, so its main button is not left below the screen', async () => {
  const watching: { look: () => void; what: 'size' | 'class' }[] = [];
  const observer = (what: 'size' | 'class') =>
    class {
      constructor(look: () => void) {
        this.observe = () => void watching.push({ look, what });
      }
      observe: () => void;
      disconnect() {}
    };
  vi.stubGlobal('ResizeObserver', observer('size'));
  vi.stubGlobal('MutationObserver', observer('class'));
  const page = { scrollHeight: 600 };
  vi.stubGlobal('innerHeight', 600);
  const was = Object.getOwnPropertyDescriptor(document, 'scrollingElement');
  Object.defineProperty(document, 'scrollingElement', { configurable: true, value: page });
  const told = (what: 'size' | 'class') => act(async () => watching.filter((w) => w.what === what).forEach((w) => w.look()));

  const s = await show(<Page />);
  expect(s.text()).toBe('fits');
  // The last name is written: the names of nine players come up, and only then the keyboard goes.
  document.documentElement.classList.add('kb-open');
  await told('class');
  page.scrollHeight = 1000;
  await told('size');
  expect(s.text()).toBe('fits');
  document.documentElement.classList.remove('kb-open');
  await told('class');
  expect(s.text()).toBe('button held at the bottom');
  await s.close();
  if (was) Object.defineProperty(document, 'scrollingElement', was);
  else Reflect.deleteProperty(document, 'scrollingElement');
});
