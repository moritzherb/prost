import { renderToStaticMarkup } from 'react-dom/server';
import type { ComponentType } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../state/AppState';
import Accordion from './accordion/Accordion';
import BeatTheDeck from './beat-the-deck/BeatTheDeck';
import Titanic from './titanic/Titanic';
import type { GameProps } from './types';

const players = ['Lena', 'Tom'].map((name, i) => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));

/** The game's first screen, with "We know the games" on or off in Settings. */
function first(Game: ComponentType<GameProps>, knowAll: boolean) {
  const saved: Record<string, string> = { 'prost:settings': JSON.stringify({ knowAll }), 'prost:players': JSON.stringify(players) };
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: () => {}, removeItem: () => {} });
  return renderToStaticMarkup(
    <AppProvider>
      <Game players={players} exit={() => {}} {...({} as Omit<GameProps, 'players' | 'exit'>)} />
    </AppProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('We know the games', () => {
  it.each([
    ['Titanic', Titanic, /Hold to pour\. /],
    ['Accordion', Accordion, /Tap a pile to move it|Deal the next card/],
    ['Beat the Deck', BeatTheDeck, /Pick a card/],
  ] as const)('leaves out what to do now in %s', (_, Game, tip) => {
    expect(first(Game, false)).toMatch(tip);
    expect(first(Game, true)).not.toMatch(tip);
  });
});
