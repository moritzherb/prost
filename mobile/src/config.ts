import { Platform } from 'react-native';
import { TestIds } from 'react-native-google-mobile-ads';
import { webUrl } from '../web/html';

/**
 * Where the web app lives online. The bundled copy runs under this address (as its origin), so
 * room links and QR codes point at the website: friends without the app join in their browser. Set
 * together with the backend when the page is built (webUrl in vite.config.ts): a staging build never
 * gets the production website.
 */
export const WEB_URL = webUrl;

/** The privacy policy (both stores and AdMob want one). */
export const PRIVACY_URL = `${WEB_URL}privacy.html`;

/*
 * Ad units from AdMob (Apps → prost → Ad units), set as EAS environment variables (see
 * docs/STORE.md). Expo only fills in process.env.EXPO_PUBLIC_… written out in full like below.
 * In development Google's test units are used: they always fill, never pay, and tapping them can't
 * get the AdMob account banned. A release build uses only the real unit; without one it shows no
 * ad of that kind, so test ads can never ship by a missing variable.
 */
const real = Platform.select({
  ios: { interstitial: process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL, rewarded: process.env.EXPO_PUBLIC_ADMOB_IOS_REWARDED },
  android: { interstitial: process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL, rewarded: process.env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED },
  default: { interstitial: undefined, rewarded: undefined },
});
export const pickUnit = (unit: string | undefined, test: string, dev: boolean): string | null => (dev ? test : unit || null);
const pick = (unit: string | undefined, test: string) => pickUnit(unit, test, __DEV__);

export const ADS = {
  /** Shown between games (when one ends), never during one. */
  interstitial: pick(real.interstitial, TestIds.INTERSTITIAL),
  /** Only when the player asks for one (a Dice Coin offer or the wheel), never on its own. */
  rewarded: pick(real.rewarded, TestIds.REWARDED),
  /** At most one interstitial in this long… */
  minGapMs: 4 * 60_000,
  /** …and none in the first minutes after opening the app. */
  graceMs: 3 * 60_000,
};
