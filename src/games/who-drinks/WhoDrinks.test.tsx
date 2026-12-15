import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../../state/AppState';
import WhoDrinks, { spinPlan } from './WhoDrinks';

const crew = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, avatar: '🙂', color: '#ffd23f' }));
const render = (n: number) =>
  renderToStaticMarkup(
    <AppProvider>
      <WhoDrinks players={crew(n)} exit={() => {}} />
    </AppProvider>,
  );
const total = (n: number, winner: number, extra: boolean) => {
  const { steps, delay } = spinPlan(n, winner, extra);
  let ms = 0;
  for (let s = 1; s <= steps; s++) ms += delay(s);
  return { steps, ms };
};

describe('Who Drinks with a big crew', () => {
  it('packs more than 12 players into the smaller grid', () => {
    expect(render(12)).toContain('class="who-drinks"');
    expect(render(13)).toContain('class="who-drinks crowd"');
  });

  it('stops on the winner and takes about as long with 20 as with 4', () => {
    for (const [n, winner, extra] of [[4, 3, true], [20, 19, false], [20, 0, true], [9, 8, true]] as const) {
      const { steps, ms } = total(n, winner, extra);
      expect(steps % n).toBe(winner);
      expect(ms).toBeLessThan(4500);
      expect(ms).toBeGreaterThan(1500);
    }
  });

  it('keeps the board and the bar in place while a sheet is open', () => {
    const css = readFileSync(join(__dirname, '../../styles/global.css'), 'utf8');
    // `hidden` on the body would make it a scroll box and drop every sticky part on a scrolled screen.
    expect(css).toMatch(/html\.sheet-open body \{\s*overflow: clip;/);
    expect(css).toMatch(/\.play-screen\.scrolls \.who-drinks :is\(\.who-drinks-hint, \.result-card\) \{\s*position: sticky;/);
  });
});
