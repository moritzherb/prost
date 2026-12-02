import { describe, expect, it } from 'vitest';
import { BOARDS, PREMIUM_BOARDS, FREE_BOARD_IDS } from './boards';
import { walk } from './logic';
import { PAWNS } from './pawns';
import { allowedPawn, cleanSettings, DEFAULT_SETTINGS, startField, stepsFor } from './premium';
import { field } from './fields';

describe('board packs', () => {
  it('the game comes with two free boards (configurable); the pack boards are Premium and sound', () => {
    expect(FREE_BOARD_IDS).toEqual(['classic', 'house-party']);
    expect(BOARDS.map((b) => b.id)).toEqual(FREE_BOARD_IDS);
    expect(PREMIUM_BOARDS.length).toBeGreaterThanOrEqual(2);
    for (const b of PREMIUM_BOARDS) {
      expect(b.premium).toBe(true);
      expect(b.fields[0].kind).toBe('start');
      expect(b.fields[b.fields.length - 1].kind).toBe('goal');
      expect(b.spots).toHaveLength(b.fields.length);
    }
    expect(new Set([...BOARDS, ...PREMIUM_BOARDS].map((b) => b.id)).size).toBe(BOARDS.length + PREMIUM_BOARDS.length);
  });
});

describe('pawn collection', () => {
  it('the classic pawns (20 colours) are free; the figures, Gold and Disco are Premium', () => {
    const free = PAWNS.filter((p) => allowedPawn(p, () => false));
    expect(free.map((p) => p.look)).toEqual(Array(20).fill('classic'));
    expect(PAWNS.filter((p) => !allowedPawn(p, () => false))).toHaveLength(12);
    expect(PAWNS.every((p) => allowedPawn(p, () => true))).toBe(true);
  });
});

describe('game settings', () => {
  it('everything off by default; Premium settings fall back when locked or damaged', () => {
    expect(cleanSettings({ length: 'short', dice: 'two', finish: 'pass', sixAgain: true }, () => false)).toEqual(DEFAULT_SETTINGS);
    expect(cleanSettings({ length: 'short', dice: 'two', finish: 'pass', sixAgain: true }, () => true)).toEqual({ length: 'short', dice: 'two', finish: 'pass', sixAgain: true });
    expect(cleanSettings({ length: 'huge', dice: 7, finish: null, sixAgain: 'yes' }, () => true)).toEqual(DEFAULT_SETTINGS);
    expect(cleanSettings('junk', () => true)).toEqual(DEFAULT_SETTINGS);
  });
  it('dice: one die, two dice added, or the small die (it shows 1–3)', () => {
    expect(stepsFor('one', [5])).toBe(5);
    expect(stepsFor('two', [5, 6])).toBe(11);
    expect(stepsFor('small', [1])).toBe(1);
    expect(stepsFor('small', [3])).toBe(3);
    expect(stepsFor('small', [6])).toBe(3);
  });
  it('a short game starts a third of the way in, never on a bridge', () => {
    const fields = [field('start'), ...Array.from({ length: 29 }, (_, i) => field(i === 9 ? 'bridge' : 'safe', 0)), field('goal')];
    expect(startField(fields, 'full')).toBe(0);
    expect(startField(fields, 'short')).toBe(9); // 30/3 = 10 is the bridge: one back
  });
  it('reach or pass the finish: no walking back past it', () => {
    const fields = [field('start'), ...Array.from({ length: 5 }, () => field('safe')), field('goal')];
    expect(walk(fields, 4, 4)).toEqual([5, 6, 5, 4]);
    expect(walk(fields, 4, 4, false)).toEqual([5, 6]);
  });
});

describe('long rolls on small boards', () => {
  it('walking back from the finish stops at the start, never below it', () => {
    const fields = [field('start'), ...Array.from({ length: 6 }, () => field('safe')), field('goal')];
    const path = walk(fields, 6, 12);
    expect(Math.min(...path)).toBe(0);
    expect(path[path.length - 1]).toBe(0);
  });
});

describe('small die', () => {
  it('shows what it moves: 1–3', async () => {
    const { smallDie } = await import('./premium');
    expect(smallDie(() => 0)).toBe(1);
    expect(smallDie(() => 0.999)).toBe(3);
  });
});

describe('free pawns for a big crew', () => {
  it('everyone gets a pawn of their own: 20 classic, then any free one rather than a repeat', async () => {
    const { freePawns } = await import('./premium');
    const want = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`p${i}`, PAWNS.find((p) => p.id === 'unicorn')!]));
    const out = freePawns(want, (p) => allowedPawn(p, () => false));
    const ids = Object.values(out).map((p) => p.id);
    expect(new Set(ids).size).toBe(25);
    expect(Object.values(out).slice(0, 20).every((p) => p.look === 'classic')).toBe(true);
  });
  it('keeps a pick that is allowed, and never doubles it', async () => {
    const { freePawns } = await import('./premium');
    const pink = PAWNS.find((p) => p.id === 'pink')!;
    const out = freePawns({ a: pink, b: PAWNS.find((p) => p.id === 'gold')! }, (p) => allowedPawn(p, () => false));
    expect(out.a.id).toBe('pink');
    expect(out.b.id).not.toBe('pink');
    expect(out.b.look).toBe('classic');
  });
});
