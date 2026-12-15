import { describe, expect, it } from 'vitest';
import { dropAfter } from './useLibraryDrag';

describe('an app dragged out of the App Library onto a home page', () => {
  const pages = [
    ['a', 'b', 'c'],
    ['d', 'e'],
  ];

  it('goes right after the app it is dropped on', () => {
    expect(dropAfter(pages, 1, 'd', 'x')).toBe('d');
    expect(dropAfter(pages, 0, 'b', 'x')).toBe('b');
  });

  it('on an empty spot goes after the last app of that page', () => {
    expect(dropAfter(pages, 1, null, 'x')).toBe('e');
    expect(dropAfter(pages, 0, null, 'x')).toBe('c');
  });

  it('on an empty page goes after the pages before it, or first of all', () => {
    expect(dropAfter([['a'], []], 1, null, 'x')).toBe('a');
    expect(dropAfter([[]], 0, null, 'x')).toBeNull();
  });

  it('already on home: never placed after itself', () => {
    expect(dropAfter(pages, 1, 'e', 'e')).toBe('d');
  });
});
