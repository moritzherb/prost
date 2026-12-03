import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PresetList, reportPreset } from './PresetShelf';
import type { Preset } from './presets';

const p = (id: string, name: string): Preset<unknown> => ({ v: 1, id, game: 'number-flip', kind: 'challenge', name, data: {}, updatedAt: 0 });
const noop = () => {};
const html = (over: Partial<Parameters<typeof PresetList>[0]> = {}) =>
  renderToStaticMarkup(<PresetList items={[p('a', 'Mine'), p('b', 'Lena’s')]} picked="b" onPick={noop} onEdit={noop} onRename={noop} onDelete={noop} onShare={noop} {...over} />);

describe('preset list', () => {
  it('lists the saved ones, the picked one marked', () => {
    const out = html();
    expect(out).toContain('Mine');
    expect(out).toMatch(/aria-pressed="true"[^>]*>[^]*Lena’s/);
  });
  it('is a labelled list of rows, not a radiogroup mixing in other buttons', () => {
    const out = html({ label: 'Rule sets' });
    expect(out).toContain('<ul class="preset-list" aria-label="Rule sets">');
    expect(out).not.toContain('radiogroup');
    expect(out).not.toContain('role="radio"');
  });
  it('Share waits while a share runs, and is gone without a backend', () => {
    expect(html({ sharing: true })).toMatch(/aria-label="Share Mine" disabled=""/);
    expect(html({ onShare: undefined })).not.toContain('Share Mine');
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

describe('reporting a loaded preset', () => {
  it('confirms the report and deletes the preset from this phone', async () => {
    const reported: string[] = [];
    const removed: string[] = [];
    const m = await reportPreset('ABC123', 'shared-ABC123', async (code) => void reported.push(code), (id) => void removed.push(id));
    expect(m).toMatchObject({ ok: true, title: 'Reported' });
    expect(m.text).toContain('deleted from this phone');
    expect(reported).toEqual(['ABC123']);
    expect(removed).toEqual(['shared-ABC123']);
  });
  it('says so when the report fails, and keeps the preset', async () => {
    const removed: string[] = [];
    const m = await reportPreset('ABC123', 'shared-ABC123', async () => { throw new Error('down'); }, (id) => void removed.push(id));
    expect(m).toMatchObject({ ok: false, title: 'Not reported' });
    expect(removed).toEqual([]);
  });
});
