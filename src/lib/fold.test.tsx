import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { show } from '../testDom';
import { movers } from './fold';

afterEach(() => vi.unstubAllGlobals());

it('a drop-down opening: what stands in a wrapper without a box glides too, not in one jump', async () => {
  const s = await show(
    <div className="bd">
      <div className="trash-deal">
        <p className="chips" />
        <p className="random" />
      </div>
      <p className="section" />
    </div>,
  );
  vi.stubGlobal('getComputedStyle', (el: { className: string }) => ({ display: el.className === 'trash-deal' ? 'contents' : 'block' }));
  expect(movers(s.box.querySelector('.bd') as unknown as Element).map((e) => e.className)).toEqual(['chips', 'random', 'section']);
  await s.close();
});

it('Trash’s deck lifts by a transform (moved by top, every frame laid the page out again)', () => {
  const css = readFileSync(join(__dirname, '../styles/global.css'), 'utf8');
  expect(css).not.toMatch(/\.tr-stock\.ready \{[^}]*animation: nudge/);
  expect(css).toMatch(/@keyframes tr-lift \{\s*50% \{\s*transform: translateY\(-6px\);/);
});
