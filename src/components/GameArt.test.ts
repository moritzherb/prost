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
  it('draws the pawn as head, collar, body and base with the same gap between each part', () => {
    const block = src.slice(src.indexOf('  party: () => ('), src.indexOf("  'rat-screw': () => {"));
    const [, cy, r] = block.match(/<circle cx="\d+" cy="(\d+)" r="(\d+)"/)!.map(Number);
    const [collar, base] = [...block.matchAll(/<rect x="\d+" y="(\d+)" width="\d+" height="(\d+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
    const bodyTop = Number(block.match(/<path d="M\d+ (\d+)H/)![1]);
    const bodyBottom = Number(block.match(/C\d+ \d+ \d+ \d+ \d+ (\d+)H/)![1]);
    expect([collar![0] - (cy! + r!), bodyTop - (collar![0] + collar![1]), base![0] - bodyBottom]).toEqual([8, 8, 8]);
  });
});

describe('GameArt', () => {
  it('has a drawing for every game (an emoji is only a placeholder)', () => {
    expect(GAMES.filter((g) => !hasArt(g.id)).map((g) => g.id)).toEqual([]);
  });

  // Drawn in white: on a light page (Discover, the profile, game nights) it can't be seen without a tile.
  it("brings the game's colour along, and every list that shows it on the plain page uses it", () => {
    for (const game of GAMES) expect(renderToStaticMarkup(createElement(GameGlyph, { game }))).toContain(`--tile:${game.color}`);
    const css = readFileSync(join(__dirname, '../styles/pop.css'), 'utf8');
    const rule = css.match(/:is\(([^)]*)\) > \.game-art \{[^}]*background: var\(--tile\)/)![1]!;
    for (const place of ['.setting-emoji', '.gn-glyph', '.profile-game-emoji', '.stat-num', '.player-stats']) expect(rule).toContain(place);
  });
});
