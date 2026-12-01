import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PresetList } from './PresetShelf';
import type { Preset } from './presets';

const p = (id: string, name: string): Preset<unknown> => ({ v: 1, id, game: 'number-flip', kind: 'challenge', name, data: {}, updatedAt: 0 });
const noop = () => {};
const html = (over: Partial<Parameters<typeof PresetList>[0]> = {}) =>
  renderToStaticMarkup(<PresetList items={[p('a', 'Mine'), p('b', 'Lena’s')]} picked="b" onPick={noop} onEdit={noop} onRename={noop} onDelete={noop} onShare={noop} {...over} />);

describe('preset list', () => {
  it('lists the saved ones, the picked one marked', () => {
    const out = html();
    expect(out).toContain('Mine');
    expect(out).toMatch(/aria-checked="true"[^>]*>[^]*Lena’s/);
  });
  it('offers rename, edit, delete and share for each', () => {
    const out = html();
    expect(out).toContain('aria-label="Rename Mine"');
    expect(out).toContain('aria-label="Edit Mine"');
    expect(out).toContain('aria-label="Delete Mine"');
    expect(out).toContain('aria-label="Share Mine"');
  });
  it('says what to do when there are none', () => {
    expect(html({ items: [] })).toContain('Nothing saved yet');
  });
});
