import { describe, expect, it } from 'vitest';
import { playWeb, reviewTarget } from './review';

describe('Rate prost', () => {
  it('opens writing a review on the App Store when the app ID is known', () => {
    expect(reviewTarget('ios', '1234567890', null)).toBe('https://apps.apple.com/app/id1234567890?action=write-review');
  });

  it('opens the Play Store app on the app page on Android', () => {
    expect(reviewTarget('android', null, 'com.moritzherb.prost')).toBe('market://details?id=com.moritzherb.prost');
    expect(playWeb('com.moritzherb.prost')).toBe('https://play.google.com/store/apps/details?id=com.moritzherb.prost');
  });

  it('has nowhere to go without the store details (the phone’s own rating sheet then)', () => {
    expect(reviewTarget('ios', null, 'com.moritzherb.prost')).toBeNull();
    expect(reviewTarget('ios', 'not-a-number', null)).toBeNull();
    expect(reviewTarget('android', null, null)).toBeNull();
    expect(reviewTarget('web', '1', 'x')).toBeNull();
  });
});
