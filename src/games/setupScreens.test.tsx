import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../state/AppState';
import { GAMES } from './registry';

const players = ['Lena', 'Tom', 'Mia', 'Ben'].map((name, i) => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));

/** A game's first screen (its setup) as a free user with four players sees it. */
function setupOf(id: string, n = 4) {
  const C = GAMES.find((g) => g.id === id)?.component;
  if (!C) throw new Error(`no local screen for ${id}`);
  return renderToStaticMarkup(
    <AppProvider>
      <C players={players.slice(0, n) as never} exit={() => {}} />
    </AppProvider>,
  );
}

describe('Pub Quiz setup', () => {
  it('has no list of what is free under the categories and question types', () => {
    const out = setupOf('pub-quiz');
    expect(out).not.toContain('Free: General knowledge');
    expect(out).toContain('Categories');
    // Hard and Impossible stay locked for a free user.
    expect(out).toMatch(/aria-label="Hard\. Premium feature, locked/);
    expect(out).toMatch(/aria-label="Impossible\. Premium feature, locked/);
  });
});
