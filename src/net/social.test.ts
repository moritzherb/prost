import { describe, expect, it } from 'vitest';
import { cleanHandle, handleText, headToHead, ranked, type BoardRow } from './social';

const row = (name: string, played: Record<string, number>, mine = false): BoardRow => ({ handle: 'ABCDEFGH', name, color: '#ffffff', mine, played });

describe('social helpers', () => {
  it('reads a friend code out in two groups and cleans what is typed', () => {
    expect(handleText('ABCDEFGH')).toBe('ABCD-EFGH');
    expect(cleanHandle(' abcd-efgh ')).toBe('ABCDEFGH');
    expect(cleanHandle('ABCDEFGHJK').length).toBe(8);
  });

  it('ranks a board by total games, ties by name', () => {
    const out = ranked([row('Cleo', { a: 1 }), row('Bea', { a: 2, b: 3 }), row('Al', { b: 1 }, true)]);
    expect(out.map((r) => [r.name, r.total])).toEqual([['Bea', 5], ['Al', 1], ['Cleo', 1]]);
    expect(out[1].mine).toBe(true);
  });

  it('puts two people side by side over every game either played', () => {
    expect(headToHead({ a: 2, c: 1 }, { b: 4, c: 1 })).toEqual([
      { game: 'b', a: 0, b: 4 },
      { game: 'a', a: 2, b: 0 },
      { game: 'c', a: 1, b: 1 },
    ]);
    expect(headToHead({}, {})).toEqual([]);
  });
});

describe('stories', () => {
  const row = (id: string, handle: string, seen: boolean, mine = false) => ({ id, handle, name: handle, color: '#112233', mine, media: `u/${id}.jpg`, texts: [], created_at: '2026-12-16T10:00:00Z', seen });
  it('groups the feed into one ring per person: yours, then those with something new, then the others', async () => {
    const { storyRings } = await import('./social');
    const rings = storyRings([row('1', 'ME', true, true), row('4', 'B', true), row('2', 'A', true), row('3', 'A', false), { id: '', handle: 'X' }]);
    expect(rings.map((r) => [r.handle, r.mine, r.stories.length, r.unseen])).toEqual([
      ['ME', true, 1, false],
      ['A', false, 2, true],
      ['B', false, 1, false],
    ]);
    expect(storyRings(null)).toEqual([]);
  });

  it('knows a video from a picture, and takes from the texts only what it can draw; a text story has nothing to show', async () => {
    const { storyRings } = await import('./social');
    const good = { t: 'Prost!', x: 0.5, y: 0.2, s: 1.5, c: '#ffffff' };
    const texts = [{ ...good, more: 1 }, { ...good, x: '0.5' }, { ...good, y: 7 }, { ...good, s: 0 }, { ...good, c: 'url(x)' }, { ...good, t: 4 }, null, 'x'];
    const [ring] = storyRings([{ ...row('1', 'A', false), texts }, { ...row('2', 'A', false), media: 'u/2.mov', texts: null }, { ...row('3', 'A', false), media: null, body: 'Only words' }]);
    expect(ring.stories.map((s) => [s.media, s.video, s.texts])).toEqual([
      ['u/1.jpg', false, [good]],
      ['u/2.mov', true, []],
    ]);
  });
});
