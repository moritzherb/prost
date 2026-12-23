import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AppProvider, type Player } from '../../state/AppState';
import { FakeNode, phone, show } from '../../testDom';
import Trash from './Trash';

const two = ['Lena', 'Tom'].map((name, i): Player => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('Trash: a card tossed by hand while it was already gliding off by itself doesn’t take back the next player’s draw', async () => {
  // The same deals in every run.
  let seed = 1;
  vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 48271) % 2147483647) / 2147483647);
  // Every animation still running, to land when the test says so.
  const flights: { onfinish?: () => void }[] = [];
  vi.spyOn(FakeNode.prototype, 'animate').mockImplementation(() => {
    const a: { cancel(): void; finished: Promise<void>; onfinish?: () => void } = { cancel() {}, finished: Promise.resolve() };
    flights.push(a);
    return a;
  });
  vi.spyOn(document, 'querySelector').mockImplementation((sel) => (sel.includes('discard') ? document.body : null));
  for (let i = 0; i < 300; i++) {
    const s = await show(
      <AppProvider>
        <Trash players={two} exit={() => {}} />
      </AppProvider>,
    );
    s.tap('Deal the cards');
    s.tap('Draw a card');
    // Not in the middle turned around for the player opposite: there a copy flies (cloneNode).
    if (!s.text().includes('Fits nowhere') || s.box.querySelector('.tr-middle')!.getAttribute('class')!.includes('flipped')) {
      await s.close();
      continue;
    }
    await s.wait(3000);
    const gliding = flights.at(-1)!;
    expect(gliding.onfinish).toBeTypeOf('function');
    s.tap('Discard pile');
    s.tap('Draw a card');
    const left = s.box.querySelector('.tr-count')!.textContent;
    gliding.onfinish!();
    await s.wait(10);
    expect(s.box.querySelector('.tr-count')!.textContent).toBe(left);
    await s.close();
    return;
  }
  throw new Error('no useless card in 300 deals');
});
