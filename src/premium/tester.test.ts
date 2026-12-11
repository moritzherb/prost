import { describe, expect, it } from 'vitest';
import { has } from './store';
import { setTesterPremium, testerPremium } from './tester';

const fake = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('tester Premium (temporary)', () => {
  it('turns Premium on and off and remembers it', () => {
    const s = fake();
    setTesterPremium(true, s);
    expect(has('premium')).toBe(true);
    expect(testerPremium(s)).toBe(true);
    setTesterPremium(false, s);
    expect(has('premium')).toBe(false);
    expect(testerPremium(s)).toBe(false);
  });
});
