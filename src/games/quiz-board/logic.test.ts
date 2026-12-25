import { describe, expect, it } from 'vitest';
import { CATEGORIES, VALUES } from './clues';
import { addPlayers, buzz, canBuzz, cleanBoard, cleanSetup, close, end, FULL, judge, newBoard, pick, ranking, rebaseBuzz, reveal, revealAll, showAnswer, toggleCat, validGuestBuzz, type Board, type Setup } from './logic';

const players = [
  { id: 'a', name: 'Ann', color: '#f00' },
  { id: 'b', name: 'Ben', color: '#0f0' },
  { id: 'c', name: 'Cem', color: '#00f' },
];
const ready = (b: Board, i = 0) => revealAll(pick(b, i));

describe('quiz board data', () => {
  it('has five clues per category, in both languages, nothing empty', () => {
    expect(CATEGORIES.length).toBeGreaterThanOrEqual(10);
    expect(new Set(CATEGORIES.map((c) => c.id)).size).toBe(CATEGORIES.length);
    for (const c of CATEGORIES) {
      expect(c.clues).toHaveLength(VALUES.length);
      for (const cl of c.clues) for (const s of [cl.q.en, cl.q.de, cl.a.en, cl.a.de]) expect(s.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('quiz board', () => {
  it('deals five different categories, 200 to 1000 each', () => {
    const b = newBoard(players);
    expect(new Set(b.cats.map((c) => c.en)).size).toBe(5);
    expect(b.clues).toHaveLength(25);
    expect(b.clues.filter((c) => c.cat === 0).map((c) => c.value)).toEqual([...VALUES]);
  });

  it('buzzing is open while the clue is still being written; it stops the writing until a wrong verdict', () => {
    let b = reveal(pick(newBoard(players), 0), 400);
    expect(b.open!.shown).toBe(400);
    expect(canBuzz(b, 'a')).toBe(true);
    b = buzz(b, 'a');
    expect(reveal(b, 100)).toBe(b);
    b = judge(b, 0, 'a', false);
    expect(b.open!.shown).toBe(400);
    expect(reveal(b, 100).open!.shown).toBe(500);
    expect(reveal(b, 900).open!.shown).toBe(FULL);
  });

  it('the first buzz wins; nobody else can buzz then', () => {
    const b = buzz(ready(newBoard(players)), 'b');
    expect(b.open!.buzz).toBe('b');
    expect(buzz(b, 'a')).toBe(b);
    expect(canBuzz(b, 'a')).toBe(false);
  });

  it('right: plus the value once, clue done, that player picks next', () => {
    const b0 = buzz(ready(newBoard(players), 3), 'b');
    const value = b0.clues[3].value;
    const b = judge(b0, 3, 'b', true);
    expect(b.scores.b).toBe(value);
    expect(b.open).toBeNull();
    expect(b.done['3']).toBe('b');
    expect(b.turn).toBe('b');
    // The same verdict again (double tap, late message): nothing changes.
    expect(judge(b, 3, 'b', true)).toBe(b);
    expect(pick(b, 3)).toBe(b);
  });

  it('wrong: minus the value, out for this clue, buzzers open again', () => {
    const b0 = buzz(ready(newBoard(players), 1), 'a');
    const v = b0.clues[1].value;
    const b = judge(b0, 1, 'a', false);
    expect(b.scores.a).toBe(-v);
    expect(b.open!.buzz).toBeNull();
    expect(canBuzz(b, 'a')).toBe(false);
    expect(canBuzz(b, 'b')).toBe(true);
    expect(judge(b, 1, 'a', false)).toBe(b);
  });

  it('everyone wrong: the answer shows; back to the board without a winner', () => {
    let b = ready(newBoard(players), 0);
    for (const p of players) b = judge(buzz(b, p.id), 0, p.id, false);
    expect(b.open!.answer).toBe(true);
    b = close(b);
    expect(b.open).toBeNull();
    expect(b.done['0']).toBe('');
    expect(b.scores).toEqual({ a: -200, b: -200, c: -200 });
  });

  it('nobody knows: the host shows the answer', () => {
    const b = close(showAnswer(pick(newBoard(players), 2)));
    expect(b.done['2']).toBe('');
    expect(Object.values(b.scores).every((s) => s === 0)).toBe(true);
  });

  it('ends when every clue is played, or by hand', () => {
    let b = newBoard(players);
    for (let i = 0; i < 25; i++) b = close(showAnswer(pick(b, i)));
    expect(b.over).toBe(true);
    expect(end(newBoard(players)).over).toBe(true);
  });

  it('ranks with shared places', () => {
    let b = newBoard(players);
    b = judge(buzz(ready(b, 4), 'a'), 4, 'a', true);
    b = judge(buzz(ready(b, 9), 'b'), 9, 'b', true);
    const r = ranking(b);
    expect(r[0].score).toBe(1000);
    expect(r.map((x) => x.place)).toEqual([1, 1, 3]);
  });

  it('takes only a guest’s own buzz, from the current state', () => {
    const b = ready(newBoard(players), 0);
    expect(validGuestBuzz(b, buzz(b, 'b'), 'b')).toBe(true);
    expect(validGuestBuzz(b, buzz(b, 'b'), 'c')).toBe(false);
    expect(validGuestBuzz(b, judge(buzz(b, 'b'), 0, 'b', true), 'b')).toBe(false);
    // Still being written: allowed.
    const early = pick(newBoard(players), 0);
    expect(validGuestBuzz(early, { ...early, open: { ...early.open!, buzz: 'a' } }, 'a')).toBe(true);
  });

  it('newcomers join with 0; stored boards are checked', () => {
    const b = addPlayers(newBoard(players), [{ id: 'd', name: 'Dee', color: '#000' }, players[0]]);
    expect(b.players).toHaveLength(4);
    expect(b.scores.d).toBe(0);
    expect(cleanBoard(JSON.parse(JSON.stringify(b)))).toEqual(b);
    expect(cleanBoard({ cats: [] })).toBeNull();
    expect(cleanBoard(null)).toBeNull();
    for (const bad of [{ players: [null] }, { cats: [...b.cats.slice(1), null] }, { scores: { a: {} } }, { clues: b.clues.map((c) => ({ ...c, cat: 9 })) }, { clues: b.clues.map((c) => ({ ...c, q: { en: 5 } })) }]) expect(cleanBoard({ ...b, ...bad })).toBeNull();
  });
});

describe('two buzzes at once (rooms)', () => {
  it('the first to reach the host answers; the later one is dropped, not taken over it', () => {
    const base = ready(newBoard(players));
    const first = buzz(base, 'a');
    expect(rebaseBuzz(first, base, buzz(base, 'b'), 'b')).toBeNull();
  });
  it('a buzz made while the state moved on otherwise still counts', () => {
    const base = ready(newBoard(players));
    const moved = { ...base, scores: { ...base.scores, a: 0 } };
    expect(rebaseBuzz(moved, base, buzz(base, 'b'), 'b')?.open?.buzz).toBe('b');
  });
});

describe('which categories the board has', () => {
  const names = (n: number, cats: string[]) => newBoard(players, () => 0, { n, cats }).cats.map((c) => c.en);
  it('takes the chosen ones and draws the rest, none twice', () => {
    const got = names(4, ['animals', 'space']);
    expect(got.slice(0, 2)).toEqual(['Animals', 'Space']);
    expect(new Set(got).size).toBe(4);
    expect(newBoard(players, undefined, { n: 3, cats: [] }).clues).toHaveLength(15);
  });
  it('one more than there is room for makes the board bigger, up to five', () => {
    let s: Setup = { n: 2, cats: [] };
    for (const c of ['animals', 'geography', 'science', 'history', 'sports', 'music', 'space']) s = toggleCat(s, c);
    expect(s).toEqual({ n: 5, cats: ['animals', 'geography', 'science', 'history', 'sports'] });
    expect(toggleCat(s, 'animals').cats).not.toContain('animals');
  });
  it('a damaged setup is put right', () => {
    expect(cleanSetup(null)).toEqual({ n: 5, cats: [] });
    expect(cleanSetup({ n: 40, cats: ['nope', 'space', 7] })).toEqual({ n: 5, cats: ['space'] });
  });
});
