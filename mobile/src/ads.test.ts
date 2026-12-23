import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The store app can't import the AdMob module in tests, so these read the source: they fail if any
// banner (or other ad format than the post-game interstitial and the rewarded ad the player asks
// for, approved in Phase 5) is ever brought back.
const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const sources = ['App.tsx', ...readdirSync(join(root, 'src')).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.test.ts')).map((f) => `src/${f}`)];

describe('ads in the store app', () => {
  it('has no banner or other ad format than the interstitial and the rewarded ad anywhere', () => {
    for (const f of sources) expect(read(f), f).not.toMatch(/BannerAd|AdSize|RewardedInterstitialAd|AppOpenAd|NativeAd|ADAPTIVE_BANNER/);
  });
  it('shows a rewarded ad only from ads.ts, only when the page asks for one, with the ticket for AdMob\'s server check', () => {
    expect(sources.filter((f) => read(f).includes('RewardedAd.createForAdRequest('))).toEqual(['src/ads.ts']);
    expect(sources.filter((f) => read(f).includes('showRewarded('))).toEqual(['App.tsx', 'src/ads.ts']);
    expect(read('App.tsx')).toMatch(/case 'rewarded':\s*\/\/[^\n]*\n\s*if \(!isUserId\(msg\.ticket\) \|\| !isUserId\(msg\.userId\)\) break;\s*void showRewarded\(msg\.ticket, msg\.userId\)/);
    expect(read('src/ads.ts')).toMatch(/serverSideVerificationOptions: \{ userId, customData: ticket \}/);
    // Never preloaded or shown on its own: created inside showRewarded only.
    expect(read('src/ads.ts').match(/RewardedAd\.createForAdRequest/g)).toHaveLength(1);
  });
  it('never ships Google\'s test units in a release build', async () => {
    expect(read('src/config.ts')).toMatch(/const pick = \(unit: string \| undefined, test: string\) => pickUnit\(unit, test, __DEV__\);/);
    expect(read('src/config.ts')).toMatch(/export const pickUnit = \(unit: string \| undefined, test: string, dev: boolean\): string \| null => \(dev \? test : unit \|\| null\);/);
  });
  it('has no banner ad unit in the config', () => {
    expect(read('src/config.ts')).not.toMatch(/banner/i);
  });
  it('shows the interstitial only after a game, and not for Premium / No Ads', () => {
    expect(read('App.tsx')).toMatch(/case 'break':\s*if \(!noAdsRef\.current\) adBreak\(\);/);
    expect(sources.filter((f) => read(f).includes('adBreak('))).toEqual(['App.tsx', 'src/ads.ts']);
  });
  it('keeps the frequency cap and the grace period after opening the app', () => {
    const config = read('src/config.ts');
    expect(config).toMatch(/minGapMs: 4 \* 60_000,/);
    expect(config).toMatch(/graceMs: 3 \* 60_000,/);
    expect(read('src/ads.ts')).toMatch(/if \(now - openedAt < ADS\.graceMs \|\| now - lastShown < ADS\.minGapMs\) return false;/);
  });
  it('counts both Premium and No Ads as ad-free', () => {
    expect(read('src/purchases.ts')).toMatch(/adFree = \(active: readonly string\[\]\) => active\.includes\('premium'\) \|\| active\.includes\('no_ads'\);/);
  });
});
