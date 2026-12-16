import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cleanCoins } from '../economy/coins';
import { Balance, coinLabel, Earn } from './Coins';

const coins = cleanCoins({
  balance: 1250,
  history: [],
  rules: { short: 5, medium: 10, long: 15, session: null, first_of_day: 5, daily_cap: null },
})!;

describe('Dice Coins page', () => {
  it('shows the balance the server sent', () => {
    expect(renderToStaticMarkup(<Balance coins={coins} />)).toMatch(/<span class="stat-num">1,250<\/span> Dice Coins/);
  });

  it('lists what a game pays and leaves out amounts still open', () => {
    const html = renderToStaticMarkup(<Earn coins={coins} />);
    expect([...html.matchAll(/class="coins-amount up">([^<]+)</g)].map((m) => m[1])).toEqual(['+5', '+10', '+15', '+5']);
    expect(html).not.toContain('Open-ended game');
    expect(html).toContain('Premium adds no coins.');
  });

  it('shows nothing to earn when no amount is set', () => {
    expect(renderToStaticMarkup(<Earn coins={{ ...coins, rules: { short: null, medium: null, long: null, session: null, firstOfDay: null } }} />)).toBe('');
  });

  it('names each change', () => {
    const at = 0;
    const nameOf = (id: string) => ({ trash: 'Trash' })[id];
    expect(coinLabel({ id: 1, kind: 'game', amount: 10, at, game: 'trash' }, nameOf)).toBe('Trash');
    expect(coinLabel({ id: 2, kind: 'game', amount: 10, at, game: 'gone' }, nameOf)).toBe('A finished game');
    expect(coinLabel({ id: 3, kind: 'day', amount: 5, at, game: null }, nameOf)).toBe('First game of the day');
    expect(coinLabel({ id: 4, kind: 'shop', amount: -250, at, game: null }, nameOf)).toBe('Coins spent');
  });
});
