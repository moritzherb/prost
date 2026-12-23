import { fire, phone, show } from '../testDom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/* "Load a code": what the late answer of the server may still do, and what a loaded challenge says. */
const m = vi.hoisted(() => ({ answer: null as null | ((p: unknown) => void), fail: null as null | ((e: Error) => void) }));
vi.mock('../net/cloud', async (real) => ({
  ...(await real<object>()),
  cloudOn: true,
  fetchContent: () => new Promise((yes, no) => ((m.answer = yes), (m.fail = no))),
}));
vi.mock('./catalog', async (real) => ({ ...(await real<object>()), useFeature: () => ({ unlocked: true, gate: (f: unknown) => f }), unlocked: () => true }));
// React asks the page whether it knows `input` events before it listens for typing.
Object.assign(document, { oninput: null });
const { default: PresetShelf } = await import('./PresetShelf');
const { default: SoloSheet } = await import('./SoloSheet');
const { listPresets } = await import('./presets');

const shared = (code: string, data: unknown) => ({ v: 1, id: `shared-${code}`, game: 'accordion', kind: 'challenge', name: 'Lena’s cards', data, updatedAt: 0 });
const cards = 'AS KH 10D 9C 8S 7H 6D 5C';

beforeEach(() => {
  vi.useFakeTimers();
  phone.clear();
  document.body.textContent = '';
});

async function ask(ui: Awaited<ReturnType<typeof show>>, code: string) {
  ui.tap('Load a code');
  await ui.wait(300);
  const field = document.body.querySelector('.preset-input')!;
  fire(Object.assign(field, { type: 'text', value: code }) as never, 'input');
  ui.tap('Load');
}

describe('loading a friend’s code', () => {
  const shelf = (pick: () => void) => (
    <PresetShelf feature="accordion.challenges" title="Mine" spec={{ game: 'accordion', kind: 'challenge', data: (x) => x }} onPick={pick} onEdit={() => {}} />
  );

  it('cancelled before the answer came: nothing is saved, picked or said, and another code can be loaded', async () => {
    const pick = vi.fn();
    const ui = await show(shelf(pick));
    await ask(ui, 'ABC123');
    const late = m.answer!;
    ui.tap('Cancel');
    await ui.wait(300);
    await ask(ui, 'DEF456');
    late(shared('ABC123', {}));
    await ui.wait(300);
    expect(pick).not.toHaveBeenCalled();
    expect(listPresets('accordion', 'challenge')).toEqual([]);
    expect(ui.text()).not.toContain('is saved on this phone');
    m.answer!(shared('DEF456', {}));
    await ui.wait(300);
    expect(pick).toHaveBeenCalledTimes(1);
    expect(ui.text()).toContain('is saved on this phone');
    await ui.close();
  });

  it('cancelled before it failed: no message comes up later', async () => {
    const ui = await show(shelf(() => {}));
    await ask(ui, 'ABC123');
    ui.tap('Cancel');
    m.fail!(new Error('down'));
    await ui.wait(300);
    expect(ui.text()).not.toContain('Not loaded');
    await ui.close();
  });

  it('a solitaire’s challenge is saved and can be reported; it starts only when it is picked', async () => {
    const play = vi.fn();
    const close = vi.fn();
    const ui = await show(
      <SoloSheet game="accordion" open onClose={close} title="Settings" features={{ daily: 'accordion.daily', challenges: 'accordion.challenges' }} rules={{}} cleanRules={() => ({})} allCards={() => []} onPlay={play}>
        {null}
      </SoloSheet>,
    );
    await ask(ui, 'ABC123');
    m.answer!(shared('ABC123', { rules: {}, cards }));
    await ui.wait(300);
    expect(play).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(ui.has('Report as inappropriate')).toBe(true);
    ui.tap('Lena’s cards');
    expect(play).toHaveBeenCalledTimes(1);
    await ui.close();
  });
});
