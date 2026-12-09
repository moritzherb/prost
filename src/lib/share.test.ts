import { afterEach, describe, expect, it, vi } from 'vitest';
import { shareOrCopy } from './share';

/** A browser without the store app: some share sheet (or none) and a clipboard that works or not. */
function browser({ share, clipboard }: { share?: () => Promise<void>; clipboard?: (s: string) => Promise<void> }) {
  const copied: string[] = [];
  vi.stubGlobal('navigator', {
    share,
    clipboard: { writeText: clipboard ?? ((s: string) => (copied.push(s), Promise.resolve())) },
  });
  return copied;
}

afterEach(() => vi.unstubAllGlobals());

describe('shareOrCopy', () => {
  it('uses the share sheet where there is one', async () => {
    const share = vi.fn(() => Promise.resolve());
    const copied = browser({ share });
    expect(await shareOrCopy({ text: 'hi', url: 'https://x' })).toBe('shared');
    expect(share).toHaveBeenCalledWith({ title: 'prost!', text: 'hi', url: 'https://x' });
    expect(copied).toEqual([]);
  });

  it('copies nothing when the person closes the sheet', async () => {
    const copied = browser({ share: () => Promise.reject(new DOMException('no', 'AbortError')) });
    expect(await shareOrCopy({ text: 'hi' })).toBe('cancelled');
    expect(copied).toEqual([]);
  });

  it('copies instead when the sheet is refused for another reason', async () => {
    const copied = browser({ share: () => Promise.reject(new DOMException('no', 'NotAllowedError')) });
    expect(await shareOrCopy({ text: 'hi', copy: 'CODE' })).toBe('copied');
    expect(copied).toEqual(['CODE']);
  });

  it('copies the link, else the text, where there is no share sheet', async () => {
    const copied = browser({});
    expect(await shareOrCopy({ text: 'hi', url: 'https://x' })).toBe('copied');
    expect(await shareOrCopy({ text: 'hi' })).toBe('copied');
    expect(copied).toEqual(['https://x', 'hi']);
  });

  it('says so when even the clipboard fails, instead of staying silent', async () => {
    browser({ clipboard: () => Promise.reject(new Error('denied')) });
    expect(await shareOrCopy({ text: 'hi' })).toBe('failed');
  });
});
