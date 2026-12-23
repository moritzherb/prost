import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GAMES } from '../games/registry';
import { AppProvider } from '../state/AppState';
import GameBar from './GameBar';

const noop = () => undefined;
const bar = (id: string, name: string) =>
  renderToStaticMarkup(
    <AppProvider>
      <GameBar game={GAMES.find((g) => g.id === id)!} turn={{ name, avatar: '🙂', color: '#ffd23f' }} playing onExit={noop} onRules={noop} />
    </AppProvider>,
  );

describe('GameBar', () => {
  it('names who is on right of their face on a clean table', () => {
    const html = bar('maexchen', 'Lena');
    expect(html).toContain('turn-chip');
    expect(html).toMatch(/turn-chip[\s\S]*class="turn-name"[^>]*>Lena</);
    expect(html).toContain('has-turn');
  });

  it('leaves the name to the game itself without a clean table', () => {
    const html = bar('arschloch', 'Lena');
    expect(html).not.toContain('turn-name');
    expect(html).not.toContain('has-turn');
  });
});
