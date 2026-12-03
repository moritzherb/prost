import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ModeSeg } from './RulesBits';

/** Every button inside a radiogroup is one of its choices (role="radio"). */
const onlyRadios = (html: string) =>
  [...html.matchAll(/role="radiogroup"[^>]*>([^]*?)<\/div>/g)].every(([, inner]) => [...inner.matchAll(/<button[^>]*>/g)].every(([b]) => b.includes('role="radio"')));

describe('mode picker', () => {
  it('a locked mode is still one of the radiogroup’s choices', () => {
    const out = renderToStaticMarkup(<ModeSeg value="classic" feature="horse-race.modes" modes={[{ id: 'classic', name: 'Classic' }, { id: 'mystery', name: 'Mystery Race' }]} onPick={() => {}} />);
    expect(out).toContain('premium-locked');
    expect(onlyRadios(out)).toBe(true);
    expect(out.match(/role="radio"/g)).toHaveLength(2);
  });
});
