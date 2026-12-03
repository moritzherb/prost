import { describe, expect, it } from 'vitest';
import { manageTarget } from './manage';

describe('manage subscription target', () => {
  it('uses the store link RevenueCat gives', () => {
    expect(manageTarget('https://apps.apple.com/account/subscriptions?x=1', 'ios', [], null)).toBe('https://apps.apple.com/account/subscriptions?x=1');
  });
  it('falls back to the store’s subscriptions page for a subscriber', () => {
    expect(manageTarget(null, 'ios', ['premium'], null)).toBe('https://apps.apple.com/account/subscriptions');
    expect(manageTarget(null, 'android', ['premium'], 'com.moritzherb.prost')).toBe('https://play.google.com/store/account/subscriptions?package=com.moritzherb.prost');
  });
  it('nowhere without a subscription, a known platform, or a safe link', () => {
    expect(manageTarget(null, 'ios', [], null)).toBeNull();
    expect(manageTarget(null, 'ios', ['no_ads'], null)).toBeNull();
    expect(manageTarget(null, 'android', ['premium'], null)).toBeNull();
    expect(manageTarget(null, 'web', ['premium'], 'x')).toBeNull();
    expect(manageTarget('javascript:alert(1)', 'ios', [], null)).toBeNull();
  });
});
