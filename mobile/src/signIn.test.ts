import { describe, expect, it } from 'vitest';
import { isNonce, isProvider, signInOptions } from './signIn';

const WEB = '1234-abc.apps.googleusercontent.com';
const IOS = '1234-ios.apps.googleusercontent.com';

describe('sign-in options', () => {
  it('Apple only on iPhones where the system offers it', () => {
    expect(signInOptions('ios', true, {}).apple).toBe(true);
    expect(signInOptions('ios', false, {}).apple).toBe(false);
    expect(signInOptions('android', true, {}).apple).toBe(false);
  });
  it('Google only with real client ids (iOS needs its own too)', () => {
    expect(signInOptions('android', false, { web: WEB }).google).toBe(true);
    expect(signInOptions('android', false, {}).google).toBe(false);
    expect(signInOptions('android', false, { web: 'not-an-id' }).google).toBe(false);
    expect(signInOptions('ios', true, { web: WEB }).google).toBe(false);
    expect(signInOptions('ios', true, { web: WEB, ios: IOS }).google).toBe(true);
  });
  it('checks what the page asks for', () => {
    expect(isProvider('apple')).toBe(true);
    expect(isProvider('facebook')).toBe(false);
    expect(isNonce('a'.repeat(64))).toBe(true);
    expect(isNonce('A'.repeat(64))).toBe(false);
    expect(isNonce('raw-value')).toBe(false);
  });
});
