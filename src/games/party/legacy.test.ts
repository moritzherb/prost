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

describe('drafts saved before Premium (legacy drafts)', () => {
  const draft = (id: string) => ({ id, name: id, rows: 10, spots: [{ x: 0, y: 0 }], kinds: [null], water: [], tunnels: [] });

  it('can be opened and finished for free; the board they become is free to play', async () => {
    const { mayOpenDraft, finishDraft, saveDraft } = await import('./boards');
    mem.set('prost:party-drafts', JSON.stringify([draft('draft-old')]));
    markLegacy();
    expect(mayOpenDraft('draft-old')).toBe(true);
    saveDraft(draft('draft-old')); // going on with it keeps its id (still legacy)
    expect(mayOpenDraft('draft-old')).toBe(true);
    saveBoard(own('own-from-old'));
    finishDraft('draft-old', 'own-from-old');
    expect(freeToPlay(customBoards().find((b) => b.id === 'own-from-old')!)).toBe(true);
    // Finished: that draft's grandfathering is used up (it can't be finished again into more boards).
    expect(mayOpenDraft('draft-old')).toBe(false);
  });

  it('new drafts need Premium, and finishing one gives no free board', async () => {
    const { mayOpenDraft, finishDraft, saveDraft } = await import('./boards');
    markLegacy();
    saveDraft(draft('draft-new'));
    expect(mayOpenDraft('draft-new')).toBe(false);
    saveBoard(own('own-new'));
    finishDraft('draft-new', 'own-new');
    expect(freeToPlay(customBoards().find((b) => b.id === 'own-new')!)).toBe(false);
  });

  it('a board list from before drafts were noted (v1) grandfathers no drafts', async () => {
    const { mayOpenDraft } = await import('./boards');
    mem.set('prost:party-legacy', JSON.stringify(['old-1']));
    mem.set('prost:party-drafts', JSON.stringify([draft('draft-x')]));
    markLegacy();
    expect(mayOpenDraft('draft-x')).toBe(false);
  });

  it('a malformed record grants nothing and breaks nothing', async () => {
    const { mayOpenDraft } = await import('./boards');
    for (const bad of ['{"v":2,"boards":"x","drafts":5}', '42', 'null-ish{', '{"v":2,"boards":[1,{}],"drafts":[null]}']) {
      mem.clear();
      mem.set('prost:party-legacy', bad);
      mem.set('prost:party-boards', JSON.stringify([toStored(own('b'))]));
      markLegacy();
      expect(freeToPlay(customBoards()[0])).toBe(false);
      expect(mayOpenDraft('anything')).toBe(false);
    }
  });
});

describe('deleting is always free', () => {
  it('removes a board and a draft without Premium, legacy or not', async () => {
    const { deleteBoard, deleteDraft, drafts, saveDraft } = await import('./boards');
    mem.set('prost:party-boards', JSON.stringify([toStored(own('old-1'))]));
    markLegacy();
    saveBoard(own('new-1'));
    saveDraft({ id: 'd', name: 'd', rows: 10, spots: [], kinds: [], water: [], tunnels: [] });
    deleteBoard('old-1');
    deleteBoard('new-1');
    deleteDraft('d');
    expect(customBoards()).toEqual([]);
    expect(drafts()).toEqual([]);
  });
});

describe('local legacy notes are a compatibility aid, not a key', () => {
  it('someone editing them can only free their own local boards, nothing else', async () => {
    const { unlocked } = await import('../../premium/catalog');
    markLegacy();
    saveBoard(own('own-new'));
    mem.set('prost:party-legacy', JSON.stringify({ v: 2, boards: ['own-new'], drafts: ['premium', 'party.share'] }));
    expect(freeToPlay(customBoards()[0])).toBe(true); // accepted: their own board on their own phone
    expect(unlocked('party.boards', new Set())).toBe(false);
    expect(unlocked('party.share', new Set())).toBe(false);
    expect(unlocked('number-flip.challenges', new Set())).toBe(false);
  });
});
