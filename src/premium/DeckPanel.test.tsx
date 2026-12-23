import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../state/AppState';
import { FEATURES } from './catalog';
import DeckPanel from './DeckPanel';
import { CLASSIC_DECK } from './deck';
import { PACKS as TREATMENT } from '../games/princess-treatment/packs';
import { PACKS as WHO } from '../games/who-drinks/packs';

const panel = (game: string, packs: typeof WHO, features: Parameters<typeof DeckPanel>[0]['features']) =>
  renderToStaticMarkup(
    <AppProvider>
      <DeckPanel game={game} packs={packs} deck={CLASSIC_DECK} features={features} onChange={() => {}} />
    </AppProvider>,
  );

describe('Saved decks', () => {
  it('are gone from Princess Treatment and 10/10, where nobody writes their own cards', () => {
    const out = panel('princess-treatment', TREATMENT, { packs: 'princess-treatment.packs', filters: 'princess-treatment.filters' });
    expect(out).not.toContain('Save and share your decks');
    expect(Object.keys(FEATURES)).not.toContain('princess-treatment.presets');
    expect(Object.keys(FEATURES)).not.toContain('ten-but.presets');
  });

  it('stay in Who Drinks (locked for a free player)', () => {
    const out = panel('who-drinks', WHO, { packs: 'who-drinks.packs', filters: 'who-drinks.filters', presets: 'who-drinks.presets' });
    expect(out).toContain('Save and share your decks');
  });
});
