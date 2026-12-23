import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setHeld } from '../../lib/hold';
import { phone, show, type FakeNode } from '../../testDom';
import { AppProvider, type Player } from '../../state/AppState';
import ReverseCharades from './ReverseCharades';
import reverseCharades from './index';

const crew = ['Lena', 'Tom', 'Mia', 'Ben', 'Ida', 'Jan', 'Eva'].map((name, i): Player => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));
const screen = (players: Player[]) => (
  <AppProvider>
    <ReverseCharades players={players} exit={() => {}} />
  </AppProvider>
);

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('Reverse Charades: the crew changes on the teams screen', () => {
  it('goes on without a player who is taken out, and keeps the others in their teams', async () => {
    const s = await show(screen(crew));
    s.tap(/Lena/);
    const team = (k: number) => s.box.querySelectorAll('.rc-team')[k].textContent;
    expect(team(1)).toContain('Lena');
    await s.render(screen(crew.filter((p) => p.name !== 'Tom')));
    expect(s.text()).not.toContain('Tom');
    expect(team(0)).toMatch(/Mia.*Ida.*Eva/);
    expect(team(1)).toMatch(/Lena.*Ben.*Jan/);
    await s.close();
  });

  it('puts a player who joins into a team', async () => {
    const s = await show(screen(crew.slice(0, 6)));
    await s.render(screen(crew));
    expect(s.box.querySelectorAll('.rc-member').length).toBe(7);
    await s.close();
  });
});

describe('Reverse Charades: typing words', () => {
  it('stands still (lib/keyboard.ts), and has no clean-table switch', async () => {
    const s = await show(screen(crew.slice(0, 6)));
    s.tap('On to the words');
    expect(s.box.querySelector('.rc-words')!.hasAttribute('data-still')).toBe(true);
    expect(reverseCharades.table).toBe('full');
    await s.close();
  });
});

describe('Reverse Charades: words and turns', () => {
  type Screen = Awaited<ReturnType<typeof show>>;
  /** Types into the word field (React's own handler: the test page has no keyboard). */
  async function type(s: Screen, value: string) {
    const el = s.box.querySelector('input') as FakeNode;
    const props = Object.entries(el).find(([k]) => k.startsWith('__reactProps'))![1] as { onChange: (e: unknown) => void };
    props.onChange({ target: { value } });
    await s.wait(1);
  }
  /** Six players, one word each, and the first turn ready to start. */
  async function toTurn(s: Screen) {
    s.tap('On to the words');
    for (const w of ['cat', 'dog', 'cow', 'owl', 'bee', 'ant']) {
      await type(s, w);
      s.tap('Add');
      s.tap(/Pass the phone|Start the game/);
      await s.wait(1000);
    }
  }

  it('a word still in the field counts when the phone is passed on', async () => {
    const s = await show(screen(crew.slice(0, 6)));
    s.tap('On to the words');
    await type(s, 'cat');
    s.tap(/Pass the phone/);
    expect(s.text()).toContain('Words in the bowl: 1');
    await s.close();
  });

  it('the same word twice counts once in the bowl', async () => {
    const s = await show(screen(crew.slice(0, 6)));
    s.tap('On to the words');
    for (const w of ['cat', 'Cat']) {
      await type(s, w);
      s.tap('Add');
    }
    expect(s.text()).toContain('Words in the bowl: 1');
    await s.close();
  });

  it('a double tap on “Pass the phone” doesn’t leave a player out', async () => {
    const s = await show(screen(crew.slice(0, 6)));
    s.tap('On to the words');
    await s.wait(1000);
    s.tap(/Pass the phone to Tom/);
    await s.wait(150);
    s.tap(/Pass the phone to/);
    expect(s.text()).toContain('Tom, your words');
    await s.close();
  });

  it('a double tap on Guessed counts once', async () => {
    const s = await show(screen(crew.slice(0, 6)));
    await toTurn(s);
    s.tap(/Start 30 seconds/);
    await s.wait(1000);
    s.tap('Guessed');
    await s.wait(150);
    s.tap('Guessed');
    expect(s.text()).toContain('This turn: +1');
    await s.wait(1000);
    s.tap('Guessed');
    expect(s.text()).toContain('This turn: +2');
    await s.close();
  });

  it('the turn waits while Shot-o-Clock is over the game', async () => {
    const s = await show(screen(crew.slice(0, 6)));
    await toTurn(s);
    s.tap(/Start 30 seconds/);
    await s.wait(10_000);
    setHeld(true);
    await s.wait(60_000);
    setHeld(false);
    await s.wait(10_000);
    expect(s.has('Guessed')).toBe(true);
    expect(s.box.querySelector('.rc-clock')!.textContent).toBe('10');
    await s.wait(11_000);
    expect(s.text()).toContain('Time’s up');
    await s.close();
  });
});
