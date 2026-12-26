import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fire, phone, show } from '../../testDom';
import Play from '../../screens/Play';
import { AppProvider } from '../../state/AppState';
import { loadGame } from '../lazy';
import doubleTrouble from './index';

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

const play = async (game: object) => {
  phone.set('prost:players', JSON.stringify(['Lena', 'Tom'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }))));
  phone.set('prost:double-trouble:game', JSON.stringify({ cells: ['Sing', ...Array(35).fill(null)], current: 0, row: null, col: null, ...game }));
  await loadGame(doubleTrouble);
  const s = await show(
    <AppProvider>
      <Play game={doubleTrouble} />
    </AppProvider>,
  );
  await s.wait(10);
  return s;
};

describe('Rows', () => {
  it('keeps the same parts in the same order whatever is rolled, so the board never moves', async () => {
    const parts = async (game: object) => {
      const s = await play(game);
      const list = s.box.querySelector('.dt')!.childNodes.map((n) => (n as { className?: string }).className);
      await s.close();
      return list;
    };
    const row = await parts({ phase: 'row' });
    expect(await parts({ phase: 'do', row: 1, col: 1 })).toEqual(row);
    // The note to write on lies over them.
    const write = await parts({ phase: 'write', row: 2, col: 1 });
    expect(write.filter((c) => c !== 'rule-note-over')).toEqual(row);
    // The button row keeps its place only as the last thing on the screen (.sticky-action, global.css).
    expect(write.at(-1)).toBe('sticky-action');
  });

  it.each([['an empty square', null], ['a rule', 'Sing']])('lights up the row, then row and column together for a moment, before %s', async (_, rule) => {
    const s = await play({ cells: [...Array(35).fill(rule), null], phase: 'row' });
    const lit = () => s.box.querySelectorAll('.lane').length;
    s.tap('Roll the row');
    await s.wait(3000);
    expect(lit()).toBe(6);
    // Not the one empty square, not the one full board: any column but the last.
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.3);
    s.tap('Roll the column');
    for (let i = 0; i < 40 && lit() === 6; i++) await s.wait(100);
    random.mockRestore();
    // 6 in the row, 6 in the column, the square rolled in both.
    expect(lit()).toBe(11);
    expect(s.box.querySelectorAll('.here')).toHaveLength(1);
    expect(s.box.querySelector('.rule-note')).toBe(null);
    expect(s.text()).not.toContain('Do what it says');
    // Only for a moment: the note (or the rule) comes half a second later.
    await s.wait(300);
    expect(lit()).toBe(11);
    await s.wait(300);
    expect(lit()).toBe(0);
    expect(s.box.querySelectorAll('.here')).toHaveLength(1);
    expect(!!s.box.querySelector('.rule-note')).toBe(!rule);
    expect(s.text().includes('Do what it says')).toBe(!!rule);
    await s.close();
  });

  it('says in a bubble what is on a square, or that it is empty', async () => {
    const s = await play({ phase: 'row' });
    const cells = s.box.querySelectorAll('.dt-cell');
    fire(cells[0], 'click');
    expect(s.box.querySelector('.spot-bubble')!.textContent).toBe('Sing');
    fire(cells[5], 'click');
    expect(s.box.querySelector('.spot-bubble')!.textContent).toBe('This square is empty');
    fire(cells[5], 'click');
    expect(s.box.querySelector('.spot-bubble')).toBe(null);
    await s.close();
  });

  it('doesn’t count the rules: the coloured squares show them', async () => {
    const s = await play({ phase: 'row' });
    expect(s.text()).not.toMatch(/of 36|Rules on the board/);
    await s.close();
  });

  it('has no clean-table switch', () => {
    expect(doubleTrouble.table).toBe('full');
  });
  it('starting over while the die still rolls stays started over', async () => {
    phone.set('prost:players', JSON.stringify(['Lena', 'Tom'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }))));
    phone.set('prost:double-trouble:game', JSON.stringify({ cells: ['Sing', ...Array(35).fill(null)], current: 0, phase: 'row', row: null, col: null }));
    await loadGame(doubleTrouble);
    const s = await show(
      <AppProvider>
        <Play game={doubleTrouble} />
      </AppProvider>,
    );
    await s.wait(10);
    s.tap('Roll the row');
    await s.wait(200);
    // The button in the bar, then the red one that confirms it.
    s.tap('Start over');
    await s.wait(300);
    const confirm = s.box.parentNode!.querySelectorAll('button').filter((b) => b.textContent === 'Start over').at(-1)!;
    fire(confirm, 'click');
    expect(s.text()).toContain('Who starts?');
    await s.wait(2000);
    expect(s.text()).toContain('Who starts?');
    s.tap('Let’s go');
    expect(s.find('Roll the row')!.hasAttribute('disabled')).toBe(false);
    await s.close();
  });
});
