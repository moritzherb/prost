import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { eagerGames } from '../../vite.config';
import { GameLoadBoundary, GameLoadError, lazyGame, loadGame } from './lazy';
import { GAMES } from './registry';

const Hello = ({ name }: { name: string }) => <p>Hello {name}</p>;

describe('lazyGame', () => {
  it('renders straight away once loaded, without a Suspense pass', async () => {
    const Game = lazyGame(() => Promise.resolve({ default: Hello }));
    await Game.load();
    expect(renderToStaticMarkup(<Game name="Lena" />)).toBe('<p>Hello Lena</p>');
  });

  it('fetches the file once, however often it is asked for', async () => {
    let calls = 0;
    const Game = lazyGame(() => (calls++, Promise.resolve({ default: Hello })));
    await Promise.all([Game.load(), Game.load()]);
    await Game.load();
    expect(calls).toBe(1);
  });

  it('keeps a failed fetch until retry, then fetches again', async () => {
    let calls = 0;
    const Game = lazyGame<{ name: string }>(() => (++calls === 1 ? Promise.reject(new Error('offline')) : Promise.resolve({ default: Hello })));
    const error = await Game.load().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GameLoadError);
    // Asked again before "Try again": the same failure, no new fetch (no endless loop of fetches).
    await expect(Game.load()).rejects.toBe(error);
    expect(calls).toBe(1);
    (error as GameLoadError).retry();
    await expect(Game.load()).resolves.toBe(Hello);
    expect(calls).toBe(2);
  });

  it('a failed fetch ahead of time is forgotten, so opening the game tries again', async () => {
    let calls = 0;
    const Game = lazyGame<{ name: string }>(() => (++calls === 1 ? Promise.reject(new Error('offline')) : Promise.resolve({ default: Hello })));
    await loadGame({ component: Game as never });
    await expect(Game.load()).resolves.toBe(Hello);
    expect(calls).toBe(2);
  });
});

describe('GameLoadBoundary', () => {
  const boundary = (error: unknown) => {
    const b = new GameLoadBoundary({ children: null, onBack: () => {} });
    b.state = GameLoadBoundary.getDerivedStateFromError(error);
    return b;
  };

  it('shows "Try again" and a way back for a file that did not load', () => {
    const out = renderToStaticMarkup(<>{boundary(new GameLoadError('offline', () => {})).render()}</>);
    expect(out).toContain('The game didn’t load.');
    expect(out).toContain('Try again');
    expect(out).toContain('Back to games');
  });

  it('passes any other error on to the app’s crash screen', () => {
    const crash = new TypeError('x is undefined');
    expect(() => boundary(crash).render()).toThrow(crash);
  });
});

describe('the registry', () => {
  it('keeps every game, its id and its place in the list', () => {
    expect(GAMES.map((g) => g.id)).toEqual([
      'bus-driver', 'hose-runter', 'kings-cup', 'klatschen', 'fuck-the-dealer', 'five-thousand', 'maexchen', 'schweinerei', 'speed', 'palace', 'president',
      'arschloch', 'horse-race', 'trash', 'who-drinks', 'princess-treatment', 'ten-but', 'party', 'rat-screw', 'color-clash', 'spellbound', 'number-flip',
      'mega-ttt', 'beat-the-deck', 'accordion', 'vierer', 'pub-quiz', 'spin-bottle', 'quiz-board', 'geo-bee', 'dice-roulette', 'titanic', 'cross-out',
      // Phase 3.2: appended, so every older game keeps its place.
      'sevens-out', 'double-trouble', 'ready-steady-go', 'luck-of-the-irish',
      'war', 'pairs',
      'twenty-words', 'reverse-charades', 'pizza-box',
      'kings-corner', 'elevens', 'twenty-one', 'gin',
      'six-stack', 'spoons', 'kemps',
    ]);
  });

  it('loads every game screen on demand (none in the start-up script)', () => {
    for (const g of GAMES) {
      for (const screen of [g.component, g.online].filter(Boolean)) expect(typeof (screen as { load?: unknown }).load, g.id).toBe('function');
    }
  });

  it('every game screen loads', async () => {
    const screens = await Promise.all(GAMES.flatMap((g) => [g.component, g.online].filter(Boolean).map((s) => (s as unknown as { load: () => Promise<unknown> }).load())));
    expect(screens.every((s) => typeof s === 'function')).toBe(true);
  });
});

describe('store app build (eagerGames)', () => {
  const transform = eagerGames().transform as (code: string, id: string) => { code: string } | null;

  it('turns a game’s on-demand screens back into plain imports', () => {
    const code = [
      "import { lazyGame } from '../lazy';",
      'export default {',
      "  component: lazyGame(() => import('./GeoBee')),",
      "  online: lazyGame(() => import('./GeoBee').then((m) => ({ default: m.GeoBeeOnline }))),",
      '};',
    ].join('\n');
    const out = transform(code, '/app/src/games/geo-bee/index.ts')!.code;
    expect(out).toContain("import __game0 from './GeoBee';");
    expect(out).toContain("import { GeoBeeOnline as __game1 } from './GeoBee';");
    expect(out).toContain('component: __game0,');
    expect(out).toContain('online: __game1,');
    expect(out).not.toContain('import(');
  });

  it('covers every game folder as written', () => {
    for (const g of GAMES) {
      const folder = g.id === 'spellbound' ? 'fantasy' : g.id;
      const id = `/app/src/games/${folder}/index.ts`;
      const out = transform(readFileSync(`src/games/${folder}/index.ts`, 'utf8'), id);
      expect(out?.code, g.id).not.toContain('lazyGame(');
    }
  });

  it('leaves other files alone', () => {
    expect(transform("lazyGame(() => import('./X'))", '/app/src/screens/Play.tsx')).toBeNull();
  });
});
