import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { CardFace } from './PlayingCard';

/** The symbols printed in the middle of a card (the corners' small ones not counted). */
const pips = (value: number) => {
  const html = renderToStaticMarkup(<CardFace card={{ value, suit: 'diamonds' }} />);
  const middle = html.slice(html.indexOf('pcard-center'), html.lastIndexOf('<span'));
  return middle.match(/M12 1\.5 20 12/g)?.length ?? 0;
};

it('a 2 to a 10 shows as many symbols as it counts, J, Q, K and A one', () => {
  expect([2, 3, 4, 5, 6, 7, 8, 9, 10].map(pips)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect([11, 12, 13, 14].map(pips)).toEqual([1, 1, 1, 1]);
});
