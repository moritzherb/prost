import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Racer, Winner } from './Racer';

describe('race figures', () => {
  it('in a lane: the picked figure in its suit, or the Ace', () => {
    const horse = renderToStaticMarkup(<Racer suit="hearts" look="horses" />);
    expect(horse).toContain('data-figure="horses"');
    expect(horse).toContain('hs-fig red');
    expect(renderToStaticMarkup(<Racer suit="spades" look="aces" />)).toContain('pcard');
  });

  it('the result shows the same figure as the race: horse, car or dog (an Ace for the classic look)', () => {
    expect(renderToStaticMarkup(<Winner suit="clubs" look="horses" />)).toContain('data-figure="horses"');
    expect(renderToStaticMarkup(<Winner suit="clubs" look="horses" />)).toContain('aria-label="Clubs"');
    expect(renderToStaticMarkup(<Winner suit="clubs" look="cars" />)).toContain('data-figure="cars"');
    const dog = renderToStaticMarkup(<Winner suit="diamonds" look="dogs" />);
    expect(dog).toContain('data-figure="dogs"');
    expect(dog).toContain('hs-finish-fig');
    const ace = renderToStaticMarkup(<Winner suit="clubs" look="aces" />);
    expect(ace).not.toContain('hs-fig');
    expect(ace).toContain('pcard');
  });
});

describe('Horse Race buttons', () => {
  const css = readFileSync(join(__dirname, '../../styles/global.css'), 'utf8');
  const src = readFileSync(join(__dirname, 'HorseRace.tsx'), 'utf8');

  it('the race button is as tall as "And they’re off", so it doesn’t jump as the race starts', () => {
    const xl = css.match(/\.big-btn-xl \{\s*min-height: (\d+)px/)?.[1];
    expect(xl).toBe('60');
    expect(css).toMatch(new RegExp(`\\.hs-actions \\.big-btn \\{[^}]*height: ${xl}px`));
    expect(css).toMatch(new RegExp(`\\.hs-auto \\{[^}]*height: ${xl}px`));
  });

  it('auto play is timed from the last card, and switching it on plays a card at once', () => {
    expect(src).toMatch(/\}, \[auto, race, held\]\);/);
    expect(src).toMatch(/if \(!auto && !held\) go\(\);/);
  });

  it('a turned side card asks for the next tap to move its Ace', () => {
    expect(src).toMatch(/race\.pending\s*\? t\(race\.pending\.effect \? EFFECT_TEXT\[race\.pending\.effect\] : '\{suit\} moves up'/);
  });
});
