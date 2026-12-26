import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Card } from '../../lib/cards';
import { PyramidCards, PyramidResult, type Game } from './Pyramid';

const card = (value: number): Card => ({ value, suit: 'hearts' } as Card);
const seats = ['Lena', 'Tom', 'Mia'].map((name, i) => ({ player: { id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }, hand: [] }));
const game = (hands: Card[][]): Game => ({ rows: 4, sipMode: 'rows' as Game['sipMode'], cards: [], toppedUp: false, flips: 10, hands, laid: [], gave: [3, 5, 0] });
const rows = (out: string) => [...out.matchAll(/class="bd-summary-row( loser)?"[^]*?class="bd-summary-name">([^<]+)<[^]*?class="bd-summary-stats">([^<]+)</g)].map(([, loser, name, stats]) => ({ name, stats, driver: !!loser }));

describe('the pyramid result', () => {
  it('shows only the cards left in each box and marks the bus driver', () => {
    const out = renderToStaticMarkup(<PyramidResult seats={seats} game={game([[card(2)], [card(3), card(4), card(5)], []])} onContinue={() => {}} />);
    expect(out).not.toContain('gave');
    expect(rows(out)).toEqual([
      { name: 'Tom', stats: '3 cards left', driver: true },
      { name: 'Lena', stats: '1 card left', driver: false },
      { name: 'Mia', stats: '0 cards left', driver: false },
    ]);
  });

  it('marks every player of a tiebreaker', () => {
    const out = renderToStaticMarkup(<PyramidResult seats={seats} game={game([[card(2), card(6)], [card(3), card(4)], []])} onContinue={() => {}} />);
    expect(rows(out).filter((r) => r.driver).map((r) => r.name)).toEqual(['Lena', 'Tom']);
  });

  it('marks them with a green border', () => {
    const css = readFileSync(join(__dirname, '../../styles/global.css'), 'utf8');
    expect(css).toMatch(/\.bd-summary-row\.loser \{\s*box-shadow: inset 0 0 0 3px var\(--good\);/);
  });
});

describe('the pyramid', () => {
  const numbers = (sipMode: Game['sipMode']) => {
    const pile = Array.from({ length: 10 }, (_, i) => card(2 + i));
    const out = renderToStaticMarkup(<PyramidCards game={{ ...game([[], [], []]), sipMode, cards: pile, flips: 0 }} nextRow={0} bubble={null} />);
    return [...out.matchAll(/class="pyramid-sips">([^<]*)</g)].map((m) => m[1]);
  };

  it('each row has what it’s worth at its left, only the number', () => {
    expect(numbers('normal')).toEqual(['4', '3', '2', '1']);
    expect(numbers('plus2')).toEqual(['8', '6', '4', '2']);
  });

  it('keeps those numbers on a clean table', () => {
    const css = readFileSync(join(__dirname, '../../styles/global.css'), 'utf8');
    expect(css).not.toMatch(/\.clean [^{}]*\.pyramid-sips/);
  });
});
