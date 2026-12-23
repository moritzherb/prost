import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResetContext } from '../../lib/turn';
import { AppProvider, type Player } from '../../state/AppState';
import { phone, show, type FakeNode } from '../../testDom';
import TwentyWords from './TwentyWords';

const crew = ['Lena', 'Tom', 'Mia', 'Ben'].map((name, i): Player => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));
const two = crew.slice(0, 2);
/** The start-over button, as the bar over the game has it. */
let startOver: (() => void) | null = null;
const setStartOver = (run: (() => void) | null) => void (startOver = run);
type Screen = Awaited<ReturnType<typeof show>>;
const open = (players = two) =>
  show(
    <AppProvider>
      <ResetContext.Provider value={setStartOver}>
        <TwentyWords players={players} exit={() => {}} />
      </ResetContext.Provider>
    </AppProvider>,
  );
/** Types into a field (React's own handler: the test page has no keyboard). */
async function type(s: Screen, el: FakeNode, value: string) {
  const props = Object.entries(el).find(([k]) => k.startsWith('__reactProps'))![1] as { onChange: (e: unknown) => void };
  props.onChange({ target: { value } });
  await s.wait(1);
}
async function toHints(s: Screen) {
  s.tap('Let’s go');
  for (let i = 0; i < 7; i++) await type(s, s.box.querySelectorAll('input')[i], `Answer${i}`);
  s.tap('Start the round');
}

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('20 Words', () => {
  it('asks only who plays; Pick random runs its light round the crew and lands on two', async () => {
    const s = await open(crew);
    expect(s.text()).toContain('Who plays?');
    expect(s.text()).not.toContain('Who starts?');
    s.tap('Pick random');
    await s.wait(100);
    expect(s.find('Pick random')!.hasAttribute('disabled')).toBe(true);
    await s.wait(8000);
    const on = s.box.querySelectorAll('.pick-chip.selected').map((c) => c.querySelector('.pick-chip-name')!.textContent);
    expect(new Set(on).size).toBe(2);
    s.tap('Let’s go');
    // One of the two gives the hints first, the other one guesses.
    const [, hinter, guesser] = /(\w+): your seven answers(\w+), don’t look/.exec(s.text())!;
    expect([hinter, guesser].sort()).toEqual([...on].sort());
    await s.close();
  });

  it('a crew of two is asked the same, with nothing to leave to chance', async () => {
    const s = await open();
    expect(s.text()).toContain('Who plays?');
    expect(s.has('Pick random')).toBe(false);
    s.tap(/Tom/);
    expect(s.has('Pick two players')).toBe(true);
    s.tap(/Tom/);
    expect(s.has('Let’s go')).toBe(true);
    await s.close();
  });

  it('asks before starting over, also while the answers are typed', async () => {
    const s = await open();
    s.tap('Let’s go');
    startOver!();
    await s.wait(10);
    expect(s.text()).toContain('Both rounds start again.');
    s.tap('Start over');
    expect(s.has('Let’s go')).toBe(true);
    await s.close();
  });

  it('a double tap on Give hint doesn’t judge the guess', async () => {
    const s = await open();
    await toHints(s);
    await type(s, s.box.querySelectorAll('input')[0], 'warm');
    s.tap('Give hint');
    await s.wait(150);
    s.tap('Right');
    expect(s.text()).toContain('Answer 1 of 7');
    await s.wait(1000);
    s.tap('Right');
    expect(s.text()).toContain('Answer 2 of 7');
    await s.close();
  });
});
