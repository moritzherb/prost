import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Apple's tracking question comes only when an advertisement can really appear; Google's consent always does.
const mock = vi.hoisted(() => ({
  os: 'ios',
  status: 'undetermined',
  canRequestAds: true,
  ads: { interstitial: 'unit' as string | null, rewarded: null as string | null, minGapMs: 0, graceMs: 0 },
  calls: [] as string[],
}));
vi.mock('react-native', () => ({ Platform: { get OS() { return mock.os; } } }));
vi.mock('./config', () => ({ ADS: mock.ads }));
vi.mock('expo-tracking-transparency', () => ({
  getTrackingPermissionsAsync: async () => ({ status: mock.status }),
  requestTrackingPermissionsAsync: async () => void mock.calls.push('tracking'),
}));
vi.mock('react-native-google-mobile-ads', () => {
  const info = () => ({ canRequestAds: mock.canRequestAds, privacyOptionsRequirementStatus: 'REQUIRED' });
  return {
    default: () => ({ setRequestConfiguration: async () => {}, initialize: async () => void mock.calls.push('sdk') }),
    AdEventType: {},
    RewardedAdEventType: {},
    MaxAdContentRating: {},
    AdsConsentPrivacyOptionsRequirementStatus: { REQUIRED: 'REQUIRED' },
    AdsConsent: {
      gatherConsent: async () => (mock.calls.push('consent'), info()),
      showPrivacyOptionsForm: async () => (mock.calls.push('choices'), info()),
    },
    InterstitialAd: { createForAdRequest: (unit: string | null) => ({ addAdEventListener: () => {}, load: () => void (unit ?? mock.calls.push('no unit')), destroy: () => {}, loaded: true, show: async () => void mock.calls.push('shown') }) },
    RewardedAd: {},
  };
});

const fresh = async () => {
  vi.resetModules();
  return import('./ads');
};
beforeEach(() => {
  Object.assign(mock, { os: 'ios', status: 'undetermined', canRequestAds: true, calls: [] });
  Object.assign(mock.ads, { interstitial: 'unit', rewarded: null });
});

describe("Apple's tracking question", () => {
  it('comes after the consent and before the ad SDK', async () => {
    expect(await (await fresh()).startAds(false)).toEqual({ ready: true, privacyOptions: true });
    expect(mock.calls).toEqual(['consent', 'tracking', 'sdk']);
  });
  it('comes with a rewarded unit alone too', async () => {
    Object.assign(mock.ads, { interstitial: null, rewarded: 'unit' });
    await (await fresh()).startAds(false);
    expect(mock.calls).toContain('tracking');
  });
  it('stays away without an ad unit, for Premium and No Ads, once answered, and on Android; the consent still runs', async () => {
    const cases: [string, () => void, boolean][] = [
      ['no unit', () => (mock.ads.interstitial = null), false],
      ['ad-free', () => {}, true],
      ['answered', () => (mock.status = 'denied'), false],
      ['Android', () => (mock.os = 'android'), false],
    ];
    for (const [name, set, adFree] of cases) {
      Object.assign(mock, { os: 'ios', status: 'undetermined', calls: [] });
      mock.ads.interstitial = 'unit';
      set();
      await (await fresh()).startAds(adFree);
      expect(mock.calls, name).toEqual(['consent', 'sdk']);
    }
  });
  it('waits for the consent: refused, nothing; allowed later in Settings, then', async () => {
    mock.canRequestAds = false;
    const ads = await fresh();
    await ads.startAds(false);
    expect(mock.calls).toEqual(['consent']);
    mock.canRequestAds = true;
    await ads.privacyChoices();
    expect(mock.calls).toEqual(['consent', 'choices', 'tracking', 'sdk']);
  });
  it('asks the store what is owned first, so that Premium is known', () => {
    expect(readFileSync(join(__dirname, '../App.tsx'), 'utf8')).toMatch(/refreshOwned\(\)\s*\.then\(\(\) => startAds\(adFree\(ownedRef\.current\)\)\)/);
  });
  it('has its reason in German too', () => {
    const config = readFileSync(join(__dirname, '../app.config.ts'), 'utf8');
    expect(config).toMatch(/de: \{\s*ios: \{[^}]*NSUserTrackingUsageDescription: '[^']*Werbung/);
  });
});

describe('the ad choices', () => {
  it('open once, however often they are tapped: a second form over the first left the app frozen under it', async () => {
    const ads = await fresh();
    await Promise.all([ads.privacyChoices(), ads.privacyChoices(), ads.privacyChoices()]);
    expect(mock.calls.filter((c) => c === 'choices')).toHaveLength(1);
    await ads.privacyChoices(); // Closed: they open again.
    expect(mock.calls.filter((c) => c === 'choices')).toHaveLength(2);
  });
});

describe('without an ad unit', () => {
  it('nothing is loaded or shown: a break goes by, and an asked-for ad is unavailable at once', async () => {
    Object.assign(mock.ads, { interstitial: null, rewarded: null });
    const ads = await fresh();
    await ads.startAds(false);
    expect(ads.adBreak()).toBe(false);
    expect(await ads.showRewarded('ticket', 'user')).toBe('unavailable');
    expect(mock.calls).toEqual(['consent', 'sdk']);
  });
});
