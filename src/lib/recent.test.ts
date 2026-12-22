import { describe, expect, it } from 'vitest';
import { suggested } from './recent';

describe('search suggestions', () => {
  it('fill a whole row of four: the games played last first, then the others', () => {
    expect(suggested(['a', 'b', 'c'], ['x', 'b', 'y', 'z'])).toEqual(['a', 'b', 'c', 'x']);
    expect(suggested([], ['x', 'y', 'z', 'w', 'v'])).toEqual(['x', 'y', 'z', 'w']);
    expect(suggested(['a'], ['a', 'x', 'y', 'z', 'w'])).toEqual(['a', 'x', 'y', 'z']);
  });
});
