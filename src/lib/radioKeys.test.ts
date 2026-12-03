import { describe, expect, it } from 'vitest';
import { radioTarget } from './radioKeys';

describe('arrow keys in a radiogroup', () => {
  it('next and previous wrap round; Home and End go to the ends', () => {
    expect(radioTarget(3, 0, 'ArrowRight')).toBe(1);
    expect(radioTarget(3, 2, 'ArrowDown')).toBe(0);
    expect(radioTarget(3, 0, 'ArrowLeft')).toBe(2);
    expect(radioTarget(3, 1, 'ArrowUp')).toBe(0);
    expect(radioTarget(3, 1, 'Home')).toBe(0);
    expect(radioTarget(3, 1, 'End')).toBe(2);
  });
  it('skips disabled choices, and other keys do nothing', () => {
    const off = (i: number) => i === 1;
    expect(radioTarget(3, 0, 'ArrowRight', off)).toBe(2);
    expect(radioTarget(3, 2, 'ArrowLeft', off)).toBe(0);
    expect(radioTarget(3, 0, 'Home', (i) => i === 0)).toBe(1);
    expect(radioTarget(3, 0, 'Tab')).toBeNull();
    expect(radioTarget(0, 0, 'ArrowRight')).toBeNull();
    expect(radioTarget(2, 0, 'ArrowRight', () => true)).toBeNull();
  });
});
