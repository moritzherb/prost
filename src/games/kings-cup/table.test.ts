import { describe, expect, it } from 'vitest';
import { seatOf, shownEffects } from './KingsCup';
import { CATEGORY_IDEAS, nextIdea, RULE_IDEAS } from './ideas';

describe('Kings Cup: the crew changing mid-game', () => {
  it('keeps the same person on when someone is added before them', () => {
    // Tom (seat 1) is on; Ann joins at the front.
    expect(seatOf(['ann', 'lena', 'tom', 'mia'], 1, 'tom')).toBe(2);
  });

  it('keeps the same person on when someone before them leaves', () => {
    expect(seatOf(['tom', 'mia'], 1, 'tom')).toBe(0);
  });

  it('hands the turn to the next in line when the one on leaves', () => {
    // Tom (seat 1 of lena, tom, mia) leaves: Mia, now in seat 1, is on.
    expect(seatOf(['lena', 'mia'], 1, 'tom')).toBe(1);
    // The last seat leaves: round to the first.
    expect(seatOf(['lena', 'tom'], 2, 'mia')).toBe(0);
  });

  it('starts from the seat number before anyone has drawn', () => {
    expect(seatOf(['lena', 'tom'], 0, null)).toBe(0);
  });
});

describe('Kings Cup: pills only change once the drawn card has turned', () => {
  const before: { rule: string | null } = { rule: 'No first names' };
  const after: { rule: string | null } = { rule: null };
  it('keeps the old rule while a Jack is still flying, drops it once it has landed', () => {
    expect(shownEffects(after, before, true, false)).toBe(before);
    expect(shownEffects(after, before, true, true)).toBe(after);
    expect(shownEffects(after, before, false, false)).toBe(after);
  });
});

describe('Kings Cup ideas', () => {
  it('never offers the same idea twice in a row', () => {
    for (let i = 0; i < 50; i++) {
      const a = nextIdea(CATEGORY_IDEAS);
      expect(nextIdea(CATEGORY_IDEAS, a)).not.toBe(a);
    }
    expect(nextIdea(RULE_IDEAS, RULE_IDEAS[0], () => 0)).toBe(RULE_IDEAS[1]);
  });
});
