import { readFileSync } from 'node:fs';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResetContext } from '../../lib/turn';
import { save } from '../../lib/storage';
import { AppProvider, type Player } from '../../state/AppState';
import { fire, phone, show, type FakeNode } from '../../testDom';
import * as logic from './logic';
import LowTide, { TideTable } from './LowTide';
import TideCard from './TideCard';

const crew = ['Lena', 'Tom', 'Mia', 'Ben'].map((name, i): Player => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));
const css = readFileSync('src/games/low-tide/LowTide.css', 'utf8');
let startOver: (() => void) | null = null;

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const open = (ui = <LowTide players={crew} exit={() => {}} />) =>
  show(
    <AppProvider>
      <ResetContext.Provider value={(run) => void (startOver = run)}>{ui}</ResetContext.Provider>
    </AppProvider>,
  );
type Screen = Awaited<ReturnType<typeof open>>;
/** All cards `n`, the first `up` of them face up. */
const beach = (n: number, up: number): logic.Beach => Array.from({ length: 12 }, (_, i) => ({ n: n + (i % 2), up: i < up }));
/** Everyone has turned two: seat `turn` is on. */
const playing = (over: Partial<logic.Game> = {}): logic.Game => ({ ...logic.newGame(4), beaches: [1, 3, 5, 7].map((n) => beach(n, 2)), pile: [6], stock: [9, 2, 4], phase: 'draw', turn: 0, n: 8, ...over });
const start = (g: logic.Game) => vi.spyOn(logic, 'newGame').mockReturnValue(g);
const inside = (s: Screen, box: string, what: string) => s.box.querySelectorAll(box).flatMap((b) => b.querySelectorAll(what));
const big = (s: Screen) => inside(s, '.lt-big', '.lt-name')[0].textContent;
const small = (s: Screen) => inside(s, '.lt-mini', '.lt-name').map((n) => n.textContent);
/** What the line over the big cards says to the eye. */
const line = (s: Screen) => inside(s, '.lt-status', '.cc-status')[0]?.textContent ?? '';

it('−2, −1 and 0 are the number alone in the middle of the sand', () => {
  for (const n of [-2, -1, 0]) {
    const card = renderToStaticMarkup(<TideCard n={n} />);
    expect(card.match(/<(rect|path|circle|g|text)\b/g)).toEqual(['<rect', '<text']);
    const [, y, size] = /y="([\d.]+)".*font-size="([\d.]+)"/.exec(card)!.map(Number);
    // Digits are about 0.73 of the letter size high: their middle is the card's, 35 of 70.
    expect(Math.abs(y - size * 0.365 - 35)).toBeLessThan(1);
  }
});

describe('Low Tide on one phone', () => {
  it('a tap on the stock right after the last player’s move counts, for the one who is on now', async () => {
    start(playing());
    const s = await open();
    s.tap('Draw a card');
    s.tap('Card 1: 1');
    expect(big(s)).toBe('Lena');
    s.tap('Draw a card');
    expect(big(s)).toBe('Tom');
    expect(inside(s, '.lt-hand', '.lt-num')[0].textContent).toBe('2');
    await s.close();
  });

  it('only the one who was on and the one who is on now change places, all others stay where they are', async () => {
    start(playing());
    const s = await open();
    expect(small(s)).toEqual(['Tom', 'Mia', 'Ben']);
    s.tap('Draw a card');
    s.tap('Card 1: 1');
    await s.wait(1500);
    expect(big(s)).toBe('Tom');
    expect(small(s)).toEqual(['Lena', 'Mia', 'Ben']);
    await s.close();
  });

  it('a column the tide took is not taken a second time on the small cards', async () => {
    // Two 9s under an 8 in the first column; the stock's top card is a 9.
    const mine: logic.Beach = Array.from({ length: 12 }, (_, i) => ({ n: i % 4 ? Math.floor(i / 4) : i ? 9 : 8, up: i < 11 }));
    start(playing({ beaches: [mine, beach(3, 2), beach(5, 2), beach(7, 2)] }));
    const s = await open();
    s.tap('Draw a card');
    s.tap('Card 1: 8');
    expect(inside(s, '.lt-big', '.lt-wave')).toHaveLength(1);
    // The wave is through before the next player's cards come up.
    await s.wait(1250);
    expect(big(s)).toBe('Lena');
    await s.wait(400);
    expect(big(s)).toBe('Tom');
    expect(s.box.querySelectorAll('.lt-wave')).toHaveLength(0);
    await s.close();
  });

  it('Start over in the bar asks, then deals anew at the table', async () => {
    const s = await open();
    expect(startOver).toBeNull();
    s.tap('Card 1, face down');
    expect(startOver).not.toBeNull();
    act(() => startOver!());
    expect(document.body.textContent).toContain('The cards are dealt again.');
    fire((document.body as unknown as FakeNode).querySelector('.os-alert-btn.danger')!, 'click');
    expect(s.box.querySelectorAll('.lt-back.lt-spot')).toHaveLength(48);
    expect(startOver).toBeNull();
    await s.close();
  });
});

describe('Low Tide says no more than it has to', () => {
  const seats = crew;
  const at = (g: logic.Game, me?: number) => open(<TideTable g={g} seats={seats} me={me} move={() => {}} />);

  it('a few words on what to do now, and nobody’s turn in words: their cards are lit', async () => {
    for (const [g, me, say] of [
      [playing({ phase: 'peek', beaches: [1, 3, 5, 7].map((n) => beach(n, 0)) }), undefined, 'Turn over two cards'],
      [playing(), undefined, 'Take a card'],
      [playing(), 0, 'Your turn'],
      [playing({ closer: 2 }), 0, 'Last turn'],
      [playing({ phase: 'place', hand: 3 }), 0, 'Swap or discard'],
      [playing({ phase: 'place', hand: 3, taken: true }), 0, 'Swap a card'],
      [playing({ phase: 'turn' }), 0, 'Turn over a card'],
      [playing(), 1, ''],
    ] as const) {
      const s = await at(g, me);
      expect(line(s)).toBe(say);
      // Still read out to those who can't see the light.
      if (!say) expect(inside(s, '.lt-status', '.sr-only')[0].textContent).toBe('Lena’s turn');
      await s.close();
    }
  });

  it('what to do is left out for a group that knows the games, but not that it is your turn', async () => {
    save('settings', { knowAll: true });
    for (const [g, say] of [[playing(), 'Your turn'], [playing({ closer: 2 }), 'Last turn'], [playing({ phase: 'turn' }), '']] as const) {
      const s = await at(g, 0);
      expect(line(s)).toBe(say);
      await s.close();
    }
  });

  it('the count: the round once, and at the end not the game’s name again under the bar', async () => {
    const done = playing({ phase: 'round-over', beaches: [1, 3, 5, 7].map((n) => beach(n, 12)), totals: [18, 42, 66, 90], scored: { points: [18, 42, 66, 90], doubled: false }, closer: 0 });
    const s = await at(done, 1);
    expect(s.box.querySelector('.bd-head')!.textContent).toBe('Round 1');
    await s.close();
    const end = await at({ ...done, phase: 'game-over', totals: [18, 42, 66, 104] }, 1);
    expect(end.box.querySelector('.bd-head')!.textContent).toBe('Lena wins');
    await end.close();
  });
});

describe('Low Tide’s table stands still', () => {
  const rule = (sel: string) => css.slice(css.indexOf(`\n${sel} {`), css.indexOf('}', css.indexOf(`\n${sel} {`)));
  it('the next player’s cards fade in where they are, and the line over them keeps its height', () => {
    const fade = css.slice(css.indexOf('@keyframes lt-in'), css.indexOf('}', css.indexOf('@keyframes lt-in')));
    expect(fade).toContain('opacity: 0');
    expect(fade).not.toContain('transform');
    // The board itself never goes away in between.
    expect(rule('.lt-big > *')).toContain('animation: lt-in');
    expect(rule('.lt-big')).not.toContain('animation');
    expect(rule('.lt-status')).toMatch(/\n {2}height: \d+px;/);
  });
});
