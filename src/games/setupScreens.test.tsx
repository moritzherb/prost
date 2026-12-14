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

describe('Number Flip setup', () => {
  it('lists 4 players next to Classic and Survival last; the Premium modes stay locked', () => {
    const out = setupOf('number-flip');
    const names = [...out.matchAll(/class="nf-mode-name">([^<]+)</g)].map((m) => m[1]);
    expect(names).toEqual(['Classic', '4 players', 'Daily challenge', 'Time attack', 'Challenges', 'Survival']);
    for (const mode of ['Survival', 'Daily challenge', 'Time attack', 'Challenges']) expect(out).toMatch(new RegExp(`aria-label="${mode}\\. Premium feature, locked`));
  });
});

describe('Pigs setup', () => {
  it('offers the pigs look but not the table: the table is picked in the Collection', () => {
    const out = setupOf('schweinerei');
    expect(out).not.toContain('Pigs &amp; table');
    expect(out).not.toMatch(/>Table</);
  });
});
