import { afterEach, describe, expect, it, vi } from 'vitest';
import { arrange, isWidget, landAt, loadOrder, loadWidgets, moveTo, newAlbum, pack, resetHome, saveOrder, saveWidgets } from './order';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
afterEach(() => store.clear());

describe('home order', () => {
  it('moves one app and lets the others make room', () => {
    expect(moveTo(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveTo(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(moveTo(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'b', 'c']);
  });

  it('keeps a stored order to the games there are, new ones at the end', () => {
    expect(arrange(['c', 'gone', 'a', 'c', 3], ['a', 'b', 'c', 'd'])).toEqual(['c', 'a', 'b', 'd']);
    expect(arrange([], ['a', 'b'])).toEqual(['a', 'b']);
  });

  it('an order from before there were widgets in it: they stay in front', () => {
    saveOrder('ios', ['b', 'a']);
    expect(loadOrder('ios', ['a', 'b', 'c'], ['w:crew', 'w:last'])).toEqual(['w:crew', 'w:last', 'b', 'a', 'c']);
    saveOrder('ios', ['b', 'w:last', 'a']);
    expect(loadOrder('ios', ['a', 'b'], ['w:last'])).toEqual(['b', 'w:last', 'a']);
  });
});

/** A page as drawn: rows of four, a widget by its last letter. */
const draw = (ids: string[], rows: number) =>
  pack(ids, rows).map((page) => {
    const cells = Array.from({ length: rows }, () => ['.', '.', '.', '.']);
    for (const { id, row, col } of page) for (const [r, c] of isWidget(id) ? [[0, 0], [0, 1], [1, 0], [1, 1]] : [[0, 0]]) cells[row + r][col + c] = id.at(-1)!.toUpperCase() === id.at(-1) ? id.at(-1)! : isWidget(id) ? id.at(-1)!.toUpperCase() : id;
    return cells.map((r) => r.join('')).join(' ');
  });

describe('where apps and widgets go', () => {
  it('a widget has the place of two by two apps, the apps fill up around it', () => {
    expect(draw(['w:x', 'w:y', 'a', 'b', 'c', 'd', 'e'], 4)).toEqual(['XXYY XXYY abcd e...']);
    expect(draw(['a', 'w:x', 'b', 'c', 'd', 'w:y', 'e'], 4)).toEqual(['abXX cdXX YYe. YY..']);
  });

  it('a page fills up before a new one starts, also after a widget that did not fit', () => {
    expect(draw(['w:x', 'a', 'b', 'c', 'w:y', 'd', 'e', 'f'], 3)).toEqual(['XXab XXcd ef..', 'YY.. YY.. ....']);
    expect(pack([], 6)).toEqual([[]]);
  });

  it('a window with hardly any height still has a place for a widget', () => {
    expect(pack(['w:x'], 1)).toEqual([[{ id: 'w:x', page: 0, row: 0, col: 0 }]]);
  });
});

describe('letting go of what is dragged', () => {
  const ids = ['w:x', 'w:y', 'a', 'b', 'c', 'd', 'e', 'f'];
  const at = (id: string, col: number, row: number, page = 0, list = ids) => landAt(list, id, 4, page, col, row);

  it('an app goes where its middle is; over its own place nothing moves', () => {
    expect(at('f', 1, 2)).toEqual(['w:x', 'w:y', 'a', 'f', 'b', 'c', 'd', 'e']);
    expect(at('b', 1.2, 2.1)).toEqual(ids);
  });

  it('past the last app it goes to the end of the page', () => {
    expect(at('a', 0, 3.9)).toEqual(['w:x', 'w:y', 'b', 'c', 'd', 'e', 'f', 'a']);
    expect(at('a', 3, 3)).toEqual(['w:x', 'w:y', 'b', 'c', 'd', 'e', 'f', 'a']);
  });

  it('a widget goes to the left or the right half, at any height', () => {
    // (Its middle is between four apps.)
    expect(draw(at('w:x', 0.5, 2.5)!, 4)).toEqual(['YYab YYcd XXef XX..']);
    expect(draw(at('w:x', 2.4, 0.6)!, 4)).toEqual(['YYXX YYXX abcd ef..']);
  });

  it('is only ever about where it is, not how it came there: it never goes to and fro', () => {
    for (const id of ids)
      for (let col = -0.4; col < 3.5; col += 0.3)
        for (let row = -0.4; row < 3.5; row += 0.3) {
          const once = at(id, col, row)!;
          expect(draw(at(id, col, row, 0, once)!, 4)).toEqual(draw(once, 4));
        }
  });

  it('on another page: among the apps there, on one that has run empty at the end', () => {
    const many = [...'abcdefghijklmnopqr'];
    expect(at('a', 1, 0, 1, many)).toEqual([...'bcdefghijklmnopqra']);
    expect(at('a', 0, 0, 1, many)).toEqual([...'bcdefghijklmnopqar']);
    expect(at('a', 0, 0, 1, [...'abcdefghijklmnopq'])).toEqual([...'bcdefghijklmnopqa']);
  });
});

describe('the widgets on the home screen', () => {
  it('are the crew and the game played last at first; the user’s own after that', () => {
    expect(loadWidgets('ios', ['a'])).toEqual([{ id: 'w:crew' }, { id: 'w:last' }]);
    saveWidgets('ios', []);
    expect(loadWidgets('ios', ['a'])).toEqual([]);
  });

  it('come back clean: only ones there are, each once, an album with four games there are at most', () => {
    saveWidgets('android', [
      { id: 'w:story' },
      { id: 'w:story' },
      { id: 'w:none' },
      null as never,
      { id: 'w:album-2', name: 'Friday', apps: ['a', 'gone', 'a', 'b', 'c', 'd', 'e'] },
      { id: 'w:album-3', name: 7 as never, apps: 'a' as never },
    ]);
    expect(loadWidgets('android', ['a', 'b', 'c', 'd', 'e'])).toEqual([{ id: 'w:story' }, { id: 'w:album-2', name: 'Friday', apps: ['a', 'b', 'c', 'd'] }, { id: 'w:album-3', name: '', apps: [] }]);
  });

  it('a second album is another one', () => {
    expect(newAlbum([{ id: 'w:crew' }])).toEqual({ id: 'w:album-1', name: '', apps: [] });
    expect(newAlbum([{ id: 'w:album-1' }, { id: 'w:album-4' }]).id).toBe('w:album-5');
  });

  it('resetting the home screen brings the first two back and takes the albums off', () => {
    saveWidgets('ios', [{ id: 'w:album-1', name: 'x', apps: [] }]);
    resetHome();
    expect(loadWidgets('ios', [])).toEqual([{ id: 'w:crew' }, { id: 'w:last' }]);
  });
});
