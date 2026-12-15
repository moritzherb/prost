import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The store app can't import the AdMob module in tests, so these read the source: they fail if any
// banner (or other ad format than the post-game interstitial) is ever brought back.
const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const sources = ['App.tsx', ...readdirSync(join(root, 'src')).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.test.ts')).map((f) => `src/${f}`)];

describe('ads in the store app', () => {
  it('has no banner or other ad format than the interstitial anywhere', () => {
    for (const f of sources) expect(read(f), f).not.toMatch(/BannerAd|AdSize|RewardedAd|RewardedInterstitialAd|AppOpenAd|NativeAd|ADAPTIVE_BANNER/);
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
