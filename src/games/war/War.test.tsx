import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newDeck } from '../../lib/cards';
import { ResetContext } from '../../lib/turn';
import { AppProvider, type Player } from '../../state/AppState';
import { phone, show } from '../../testDom';
import war from './index';
import * as logic from './logic';
import War from './War';

const crew = ['Lena', 'Tom', 'Mia'].map((name, i): Player => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));
let startOver: (() => void) | null = null;

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  // The bottom player holds the high half of the deck: they win the first battle.
  const deck = newDeck().sort((a, b) => b.value - a.value);
  const real = logic.newWar;
  vi.spyOn(logic, 'newWar').mockImplementation(() => real(deck));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const open = (players: Player[]) =>
  show(
    <AppProvider>
      <ResetContext.Provider value={(run) => void (startOver = run)}>
        <War players={players} exit={() => {}} />
      </ResetContext.Provider>
    </AppProvider>,
  );
type Screen = Awaited<ReturnType<typeof open>>;
const counts = (s: Screen) => s.box.querySelectorAll('.war-count').map((n) => n.textContent);

describe('War', () => {
  it('asks who plays with a crew of two as well', async () => {
    const s = await open(crew.slice(0, 2));
    expect(s.text()).toContain('Who plays?');
    s.tap(/Tom/);
    expect(s.has('Pick two players')).toBe(true);
    s.tap(/Tom/);
    expect(s.has('Deal the cards')).toBe(true);
    // Two of two: nothing to leave to chance.
    expect(s.has('Pick random')).toBe(false);
    await s.close();
  });

  it('Pick random always lands on two different players', async () => {
    const s = await open(crew);
    for (let i = 0; i < 12; i++) {
      s.tap('Pick random');
      await s.wait(8000);
      expect(s.box.querySelectorAll('.pick-chip.selected')).toHaveLength(2);
      expect(s.has('Deal the cards')).toBe(true);
    }
    await s.close();
  });

  it('tells who has the higher card a moment after both cards are up, not at once', async () => {
    const s = await open(crew.slice(0, 2));
    s.tap('Deal the cards');
    s.tap('Flip for both');
    expect(s.box.querySelector('.took')).toBe(null);
    expect(s.text()).not.toContain('takes the cards');
    expect(counts(s)).toEqual(['Cards: 25', 'Cards: 25']);
    // As soon as the cards have landed (their way takes half a second).
    await s.wait(500);
    expect(s.box.querySelector('.took')).toBe(null);
    await s.wait(150);
    expect(s.box.querySelector('.took')).not.toBe(null);
    expect(s.text()).toContain('Lena takes the cards');
    expect(counts(s)).toEqual(['Cards: 25', 'Cards: 27']);
    await s.close();
  });

  it('starting over deals new cards to the same two, without the setup', async () => {
    const s = await open(crew);
    s.tap(/Mia/);
    s.tap('Deal the cards');
    s.tap('Flip for both');
    await s.wait(1100);
    startOver!();
    await s.wait(0);
    s.tap('Start over');
    expect(counts(s)).toEqual(['Cards: 26', 'Cards: 26']);
    expect(s.text()).not.toContain('Who plays?');
    expect(s.text()).toContain('Mia');
    await s.close();
  });

  it('a pile is a few cards lying anyhow, fewer the smaller it gets', async () => {
    const s = await open(crew.slice(0, 2));
    s.tap('Deal the cards');
    const cards = () => s.box.querySelectorAll('.war-pile').map((p) => p.querySelectorAll('.war-card').length);
    expect(cards()).toEqual([7, 7]);
    const turned = s.box.querySelector('.war-pile')!.querySelectorAll('.war-card').map((c) => String((c.style as Record<string, unknown>).rotate));
    expect(new Set(turned).size).toBe(7);
    for (let i = 0; i < 14; i++) {
      s.tap('Flip for both');
      await s.wait(1100);
    }
    const [far, near] = cards();
    expect(far).toBeLessThan(5);
    expect(near).toBeGreaterThan(7);
    await s.close();
  });

  it('has no clean-table switch', () => {
    expect(war.table).toBe('full');
  });
});
