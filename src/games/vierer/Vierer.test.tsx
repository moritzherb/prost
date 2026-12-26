import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card } from '../../lib/cards';
import { AppProvider } from '../../state/AppState';
import { phone, show } from '../../testDom';
import { newGame, type Game } from './logic';

/* The table as one phone sees it, in a state set by the test. */
const table = vi.hoisted(() => ({ g: null as unknown }));
const seats = ['Lena', 'Tom', 'Mia', 'Jonas'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }));
vi.mock('../../net/table', async (real) => ({
  ...(await real<typeof import('../../net/table')>()),
  useTable: () => ({ state: { g: table.g, seats }, set: () => {}, move: () => {}, room: { members: [] }, isHost: true, myId: 'Lena', connected: true, waiting: false }),
}));
const { default: Vierer } = await import('./Vierer');

const open = (g: Partial<Game>) => {
  table.g = { ...newGame(0), ...g };
  return show(
    <AppProvider>
      <Vierer />
    </AppProvider>,
  );
};
const score = (s: Awaited<ReturnType<typeof open>>, i: number) => s.box.querySelectorAll('.vr-seat-score')[i];

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('4er: points', () => {
  it('points against a player are red with a minus, the Jacks round’s gift has a plus', async () => {
    const s = await open({ scores: [40, 0, -50, 0] });
    expect(score(s, 0).textContent).toBe('−40');
    expect(score(s, 0).className).toContain('bad');
    expect(score(s, 1).textContent).toBe('0');
    expect(score(s, 1).className).not.toContain('bad');
    expect(score(s, 2).textContent).toBe('+50');
    await s.close();
  });

  it('after a round: who got what stays until tapped, and only then the next round is picked', async () => {
    const s = await open({ caller: 0 });
    table.g = { ...newGame(3), deal: 2, seq: 60, phase: 'call', caller: 0, played: ['queens'], scores: [0, 40, 0, 0], lastRound: { kind: 'queens', points: [0, 40, 0, 0] } };
    await s.render(
      <AppProvider>
        <Vierer />
      </AppProvider>,
    );
    await s.wait(20000);
    expect(s.has(/Tap to go on/)).toBe(true);
    expect(s.text()).toContain('−40');
    expect(s.has(/King of clubs/)).toBe(false);
    s.tap(/Tap to go on/);
    expect(s.has(/Tap to go on/)).toBe(false);
    expect(s.has(/King of clubs/)).toBe(true);
    await s.close();
  });

  it('it goes by itself once the next round is under way', async () => {
    const s = await open({ caller: 1 });
    const next = { ...newGame(0), deal: 2, seq: 60, phase: 'call' as const, played: ['queens' as const], lastRound: { kind: 'queens' as const, points: [0, 40, 0, 0] } };
    const ui = () => (
      <AppProvider>
        <Vierer />
      </AppProvider>
    );
    table.g = next;
    await s.render(ui());
    expect(s.has(/Tap to go on/)).toBe(true);
    table.g = { ...next, phase: 'tricks', round: 'king', seq: 61 };
    await s.render(ui());
    expect(s.has(/Tap to go on/)).toBe(false);
    await s.close();
  });
});

describe('4er: the table', () => {
  it('a rule set is explained while the next round is picked, not during it', async () => {
    const rules = { points: { queen: 20, king: 50, trick: 5, first: -50, second: -20 }, set: 'hardcore' as const, flow: [], teams: false };
    const pick = await open({ phase: 'call', rules });
    expect(pick.text()).toContain('Hardcore');
    await pick.close();
    const play = await open({ phase: 'tricks', round: 'queens', rules });
    expect(play.text()).not.toContain('Hardcore');
    await play.close();
  });

  it('the button under the hand sorts it by value, and by suit again', async () => {
    const hand: Card[] = [
      { value: 9, suit: 'hearts' },
      { value: 3, suit: 'spades' },
      { value: 5, suit: 'clubs' },
    ];
    const s = await open({ phase: 'tricks', round: 'queens', turn: 1, hands: [hand, hand, hand, hand] });
    const x = () => s.box.querySelectorAll('.vr-card').map((c) => [Number(/translate\((-?[\d.]+)/.exec(String(c.style.transform))?.[1]), c.getAttribute('data-card')] as const);
    const row = () => x().sort((a, b) => a[0] - b[0]).map((c) => c[1]?.replace(/\D/g, ''));
    expect(row()).toEqual(['9', '3', '5']);
    s.tap('Sort your cards');
    expect(row()).toEqual(['3', '5', '9']);
    s.tap('Sort your cards');
    expect(row()).toEqual(['9', '3', '5']);
    await s.close();
  });
});
