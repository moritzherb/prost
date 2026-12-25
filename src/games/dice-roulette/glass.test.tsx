import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../../state/AppState';
import { loadGame } from '../lazy';
import { GAMES } from '../registry';
import { Glass } from './DiceRoulette';
import { GLASS_KINDS } from './logic';

const players = ['Lena', 'Tom'].map((name, i) => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));

describe('Dice Roulette table', () => {
  it('shows one grey die before the first roll, not two', async () => {
    const game = GAMES.find((g) => g.id === 'dice-roulette')!;
    await loadGame(game);
    const C = game.component!;
    const out = renderToStaticMarkup(
      <AppProvider>
        <C players={players as never} exit={() => {}} />
      </AppProvider>,
    );
    expect(out.match(/class="nf-die3d"/g)).toHaveLength(1);
  });

  it('gives every glass kind the same frosted rim inside the top', () => {
    for (const kind of GLASS_KINDS) {
      const out = renderToStaticMarkup(<Glass full kind={kind} />);
      expect(out.match(/class="dr-frost"/g), kind).toHaveLength(1);
    }
  });

  it('shows the floor inside every empty glass but the wine’s, above the foot it stands on', () => {
    for (const kind of GLASS_KINDS) {
      const out = renderToStaticMarkup(<Glass full={false} kind={kind} />);
      expect(out.match(/class="dr-floor"/g) ?? [], kind).toHaveLength(kind === 'wine' ? 0 : 1);
    }
  });

  it('keeps the beer handle outside the wall the beer is clipped to', () => {
    const out = renderToStaticMarkup(<Glass full kind="beer" />);
    // The mug's right wall is at x 62 at the top and slants in to 60 at the bottom (y 80).
    const [, x1, y1, x2, y2] = out.match(/class="dr-handle" d="M([\d.]+) ([\d.]+)C[^"]* ([\d.]+) ([\d.]+)"/)!.map(Number);
    const wall = (y: number) => 62 - (2 * (y - 14)) / (80 - 14);
    expect(x1).toBeGreaterThanOrEqual(wall(y1));
    expect(x2).toBeGreaterThanOrEqual(wall(y2));
    expect(out).toContain('stroke-linecap="butt"');
  });
});
