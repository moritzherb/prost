import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GAMES } from '../games/registry';
import { GameGlyph } from '../home/AppIcon';
import { hasArt } from './GameArt';

const src = readFileSync(join(__dirname, 'GameArt.tsx'), 'utf8');

describe('Party icon', () => {
  it('draws the pawn as head, collar and body with the same gap between them, the body standing on its base without one', () => {
    const block = src.slice(src.indexOf('  party: () => ('), src.indexOf("  'rat-screw': () => {"));
    const [, cy, r] = block.match(/<circle cx="\d+" cy="(\d+)" r="(\d+)"/)!.map(Number);
    const [collar, base] = [...block.matchAll(/<rect x="\d+" y="(\d+)" width="\d+" height="(\d+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
    const bodyTop = Number(block.match(/<path d="M\d+ (\d+)H/)![1]);
    const bodyBottom = Number(block.match(/V(\d+)H\d+V/)?.[1] ?? block.match(/C\d+ \d+ \d+ \d+ \d+ (\d+)H/)![1]);
    expect([collar![0] - (cy! + r!), bodyTop - (collar![0] + collar![1])]).toEqual([8, 8]);
    expect(bodyBottom).toBeGreaterThan(base![0]);
  });
});

describe('GameArt', () => {
  it('has a drawing for every game (an emoji is only a placeholder)', () => {
    expect(GAMES.filter((g) => !hasArt(g.id)).map((g) => g.id)).toEqual([]);
  });

  describe('the five the owner had changed', () => {
    const svg = (id: string) => renderToStaticMarkup(createElement(GameGlyph, { game: GAMES.find((g) => g.id === id)! }));
    /** What is drawn on top of the white shape, in colours of its own. */
    const onTop = (id: string) => svg(id).slice(svg(id).lastIndexOf('</mask>'));
    const fills = (id: string) => [...onTop(id).matchAll(/fill="(#[0-9a-f]{6})"/g)].map((m) => m[1]);

    it('Pizza Box: the gap below the crust runs out past both edges of the slice, the pepperoni is red', () => {
      const gap = svg('pizza-box').match(/<path d="M([\d.]+) [^"]*[ L]([\d.]+) [\d.]+" fill="none" stroke="#000"/)!;
      expect(Number(gap[1])).toBeLessThan(6);
      expect(Number(gap[2])).toBeGreaterThan(58);
      expect(onTop('pizza-box').match(/<circle/g)).toHaveLength(3);
      expect(fills('pizza-box')).toEqual(['#d0342c']);
    });

    it('Pairs: both hearts are red', () => {
      expect(fills('pairs')).toEqual(['#e63946', '#e63946']);
    });

    it('Rows: the squares written on have a colour each', () => {
      expect(new Set(fills('double-trouble')).size).toBe(3);
    });

    it("Kemp's: only the eyes, one open and one winking", () => {
      expect(svg('kemps').match(/<circle/g)).toHaveLength(1);
      expect(svg('kemps').match(/<path/g)).toHaveLength(1);
    });

    it("Elevens: the 11 is written in the icons' font, in the middle of the card", () => {
      expect(svg('elevens')).toMatch(/<text x="32"[^>]*text-anchor="middle"[^>]*font-family="var\(--font-display\)"[^>]*>11<\/text>/);
    });
  });

  // Drawn in white: on a light page (the profile, game nights) it can't be seen without a tile.
  it("brings the game's colour along, and every list that shows it on the plain page uses it", () => {
    for (const game of GAMES) expect(renderToStaticMarkup(createElement(GameGlyph, { game }))).toContain(`--tile:${game.color}`);
    const css = readFileSync(join(__dirname, '../styles/pop.css'), 'utf8');
    const rule = css.match(/:is\(([^)]*)\) > \.game-art \{[^}]*background: var\(--tile\)/)![1]!;
    for (const place of ['.setting-emoji', '.gn-glyph', '.profile-game-emoji', '.stat-num', '.player-stats']) expect(rule).toContain(place);
  });
});
