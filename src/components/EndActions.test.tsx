import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import EndActions from './EndActions';

const noop = () => undefined;

describe('EndActions', () => {
  it('puts the restart first, extras next, and the way out last', () => {
    const html = renderToStaticMarkup(
      <EndActions again={noop} exit={noop}>
        <button>Extra</button>
      </EndActions>,
    );
    const again = html.indexOf('Play again');
    const extra = html.indexOf('Extra');
    const exit = html.indexOf('Back to games');
    expect(again).toBeGreaterThan(-1);
    expect(extra).toBeGreaterThan(again);
    expect(exit).toBeGreaterThan(extra);
    expect(html).toContain('sticky-action');
    expect(html).not.toContain('Waiting for the host');
  });

  it('takes a game-specific restart label', () => {
    expect(renderToStaticMarkup(<EndActions again={noop} againLabel="Next race" />)).toContain('Next race');
  });

  it('tells a guest who cannot restart to wait for the host', () => {
    const html = renderToStaticMarkup(<EndActions />);
    expect(html).toContain('Waiting for the host…');
    expect(html).not.toContain('<button');
  });
});

// Every game names its restart the same way, so players aren't hunting for "New game" vs "Rematch".
describe('end-screen wording across games', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(f) && !/\.test\./.test(f) ? [p] : [];
    });
  // Built at runtime so the i18n scan doesn't read these as strings needing a translation.
  it.each(['New game', 'Rematch', 'Race again'])('no game labels its restart %s', (label) => {
    const call = ['t', `('${label}')`].join('');
    const hits = files(join(__dirname, '../games')).filter((f) => readFileSync(f, 'utf8').includes(call));
    expect(hits).toEqual([]);
  });
});
