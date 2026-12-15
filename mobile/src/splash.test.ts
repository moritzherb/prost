import { describe, expect, it } from 'vitest';
import config, { ANDROID_SPLASH_DP } from '../app.config';

type Splash = { image: string; imageWidth: number; android: { image: string; imageWidth: number; dark: { image: string } } };

const splash = () => {
  const entry = config.plugins?.find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen');
  return (entry as [string, Splash])[1];
};

describe('Android splash', () => {
  it('shows the launcher icon’s own die at the launcher icon’s scale, in light and dark', () => {
    const s = splash();
    const foreground = config.android?.adaptiveIcon?.foregroundImage;
    expect(s.android.image).toBe(foreground);
    expect(s.android.dark.image).toBe(foreground);
    // Adaptive icon 108 dp, splash icon slot 288 dp: the foreground fills the slot.
    expect(s.android.imageWidth).toBe(ANDROID_SPLASH_DP);
    expect(ANDROID_SPLASH_DP).toBe(288);
  });

  it('keeps the small die on iOS, where the page’s turning die takes over in place', () => {
    expect(splash().imageWidth).toBe(78);
    expect(splash().image).toBe('./assets/splash-icon.png');
  });
});
