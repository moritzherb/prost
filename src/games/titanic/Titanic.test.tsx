import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../../state/AppState';
import Titanic from './Titanic';

const players = ['Lena', 'Tom'].map((name, i) => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));

describe('Titanic', () => {
  it('has no mode choice: every new game is the shot glass in a pint', () => {
    const out = renderToStaticMarkup(
      <AppProvider>
        <Titanic players={players as never} exit={() => {}} />
      </AppProvider>,
    );
    expect(out).not.toContain('Full glass');
    expect(out).not.toContain('tt-modes');
    expect(out).toContain('Hold to pour. Let go when you dare.');
  });
});
