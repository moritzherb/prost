import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Racer, Winner } from './Racer';

describe('race figures', () => {
  it('in a lane: the picked figure in its suit, or the Ace', () => {
    const horse = renderToStaticMarkup(<Racer suit="hearts" look="horses" />);
    expect(horse).toContain('🐎');
    expect(horse).toContain('hs-fig red');
    expect(renderToStaticMarkup(<Racer suit="spades" look="aces" />)).toContain('pcard');
  });

  it('the result shows the same figure as the race: horse, car or dog (an Ace for the classic look)', () => {
    expect(renderToStaticMarkup(<Winner suit="clubs" look="horses" />)).toContain('🐎');
    expect(renderToStaticMarkup(<Winner suit="clubs" look="horses" />)).toContain('aria-label="Clubs"');
    expect(renderToStaticMarkup(<Winner suit="clubs" look="cars" />)).toContain('🏎️');
    const dog = renderToStaticMarkup(<Winner suit="diamonds" look="dogs" />);
    expect(dog).toContain('🐕');
    expect(dog).toContain('hs-finish-fig');
    const ace = renderToStaticMarkup(<Winner suit="clubs" look="aces" />);
    expect(ace).not.toContain('hs-fig');
    expect(ace).toContain('pcard');
  });
});
