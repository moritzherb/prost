import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BOARDS, customBoards, freeToPlay, markLegacy, saveBoard, toStored, type Board } from './boards';

let mem: Map<string, string>;
beforeEach(() => {
  mem = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
});

/** A small custom board as the editor saves it. */
const own = (id: string): Board => {
  // A straight path down the left edge: start, 8 plain fields, finish.
  const snake = Array.from({ length: 10 }, (_, i) => ({ x: 0, y: i }));
  return { id, name: id, theme: 'classic', cols: 3, rows: 12, spots: snake, fields: snake.map((_, i) => ({ kind: i === 0 ? 'start' : i === 9 ? 'goal' : 'safe' }) as Board['fields'][number]), water: [], tunnels: [], custom: true };
};

describe('boards saved before Premium (legacy)', () => {
  it('stay free to play forever; new ones need Premium', () => {
    mem.set('prost:party-boards', JSON.stringify([toStored(own('old-1')), toStored(own('old-2'))]));
    markLegacy();
    saveBoard(own('new-1'));
    markLegacy(); // later starts change nothing
    const byId = Object.fromEntries(customBoards().map((b) => [b.id, b]));
    expect(Object.keys(byId).sort()).toEqual(['new-1', 'old-1', 'old-2']);
    expect(freeToPlay(byId['old-1'])).toBe(true);
    expect(freeToPlay(byId['old-2'])).toBe(true);
    expect(freeToPlay(byId['new-1'])).toBe(false);
  });

  it('never deletes or changes a saved board', () => {
    const before = JSON.stringify([toStored(own('old-1'))]);
    mem.set('prost:party-boards', before);
    markLegacy();
    expect(mem.get('prost:party-boards')).toBe(before);
  });

  it('a phone with no boards yet has no legacy ones', () => {
    markLegacy();
    saveBoard(own('new-1'));
    expect(freeToPlay(customBoards()[0])).toBe(false);
  });

  it('the boards the game comes with are free', () => {
    expect(BOARDS.every(freeToPlay)).toBe(true);
  });

  it('a damaged legacy list counts as none, without breaking', () => {
    mem.set('prost:party-legacy', '"oops"');
    mem.set('prost:party-boards', JSON.stringify([toStored(own('old-1'))]));
    markLegacy();
    expect(freeToPlay(customBoards()[0])).toBe(false);
  });
});

describe('a tampered legacy list', () => {
  it('that isn’t even JSON makes nothing legacy (it never marks the boards there now)', () => {
    mem.set('prost:party-legacy', '{not json');
    mem.set('prost:party-boards', JSON.stringify([toStored(own('premium-1'))]));
    markLegacy();
    expect(freeToPlay(customBoards()[0])).toBe(false);
  });
});
