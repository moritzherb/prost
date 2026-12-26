import { getTrackingPermissionsAsync, requestTrackingPermissionsAsync } from 'expo-tracking-transparency';
import { Platform } from 'react-native';
import mobileAds, {
  AdEventType,
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  InterstitialAd,
  MaxAdContentRating,
  RewardedAd,
  RewardedAdEventType,
  type AdsConsentInfo,
} from 'react-native-google-mobile-ads';
import { ADS } from './config';

/*
 * Ads, in the order Google and Apple want:
 *  1. ask for consent where the law requires it (EU/UK/…: Google's UMP form, set up in AdMob
 *     under Privacy & messaging), and nothing is requested before that;
 *  2. on iPhones, Apple's tracking question (App Tracking Transparency), only when an ad can really
 *     appear: consent given, an ad unit set, no Premium or No Ads;
 *  3. only then start the ad SDK, for grown-ups only (the app is 18+).
 * Interstitials only ever come at a natural pause (a game just ended), never during a game. A
 * rewarded ad only shows when the player asks for one.
 */

export interface AdsState {
  /** Ads may be requested (consent given, or not needed). */
  ready: boolean;
  /** The law asks for a way to change the ad choices later (the app shows it in Settings). */
  privacyOptions: boolean;
}

let canRequest = false;
let openedAt = Date.now();
let lastShown = 0;
let showing = false;
let interstitial: InterstitialAd | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;

const stateOf = (info: AdsConsentInfo | null): AdsState => ({
  ready: !!info?.canRequestAds,
  privacyOptions: info?.privacyOptionsRequirementStatus === AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
});

/** Once, when the app starts. adFree: this player owns Premium or No Ads. */
export async function startAds(adFree: boolean): Promise<AdsState> {
  openedAt = Date.now();
  mayTrack = !adFree && !!(ADS.interstitial || ADS.rewarded);
  let info: AdsConsentInfo | null = null;
  try {
    info = await AdsConsent.gatherConsent();
  } catch {
    // Offline or the form failed: what was decided last time still counts.
    info = await AdsConsent.getConsentInfo().catch(() => null);
  }
  const state = stateOf(info);
  canRequest = state.ready;
  if (canRequest) await startSdk();
  return state;
}

let mayTrack = false;
async function askTracking() {
  if (!mayTrack || Platform.OS !== 'ios') return;
  try {
    const { status } = await getTrackingPermissionsAsync();
    if (status === 'undetermined') await requestTrackingPermissionsAsync();
  } catch {
    /* not available: ads stay non-personalised */
  }
}

let sdkStarted = false;
async function startSdk() {
  if (sdkStarted) return;
  sdkStarted = true;
  await askTracking();
  try {
    await mobileAds().setRequestConfiguration({
      // A drinking-games app: adults only, and no ads meant for children.
      maxAdContentRating: MaxAdContentRating.MA,
      tagForChildDirectedTreatment: false,
      tagForUnderAgeOfConsent: false,
    });
    await mobileAds().initialize();
    loadInterstitial();
  } catch {
    sdkStarted = false;
  }
}

function loadInterstitial() {
  clearTimeout(retry);
  if (!ADS.interstitial) return;
  const old = interstitial;
  if (old) setTimeout(() => old.destroy(), 0);
  const ad = InterstitialAd.createForAdRequest(ADS.interstitial);
  ad.addAdEventListener(AdEventType.CLOSED, () => {
    showing = false;
    loadInterstitial();
  });
  ad.addAdEventListener(AdEventType.ERROR, () => {
    showing = false;
    // No fill or offline: try again in a while (never in a tight loop).
    retry = setTimeout(loadInterstitial, 90_000);
  });
  ad.load();
  interstitial = ad;
}

/**
 * A game just ended. Shows an interstitial if one is ready and the last one was long enough ago
 * (and the app wasn't opened just now). Returns whether an ad shows.
 */
export function adBreak(now = Date.now()): boolean {
  if (!canRequest || showing || !interstitial?.loaded) return false;
  if (now - openedAt < ADS.graceMs || now - lastShown < ADS.minGapMs) return false;
  showing = true;
  lastShown = now;
  interstitial.show().catch(() => {
    showing = false;
    loadInterstitial();
  });
  return true;
}

export type RewardedResult = 'earned' | 'closed' | 'unavailable';

/**
 * A rewarded ad the player asked for. AdMob carries the ticket and the user to its server-side
 * verification callback (supabase/functions/admob-ssv), which is what pays: this answer only tells
 * the page when to ask the server. 'closed': shut before the reward; 'unavailable': no consent, no
 * unit, no fill in time or an error.
 */
export function showRewarded(ticket: string, userId: string): Promise<RewardedResult> {
  const unit = ADS.rewarded;
  if (!canRequest || !sdkStarted || showing || !unit) return Promise.resolve('unavailable');
  showing = true;
  return new Promise((resolve) => {
    let earned = false;
    let done = false;
    const ad = RewardedAd.createForAdRequest(unit, { serverSideVerificationOptions: { userId, customData: ticket } });
    const finish = (result: RewardedResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      showing = false;
      offs.forEach((off) => off());
      resolve(result);
    };
    // No fill in this long: the player isn't kept waiting.
    const timer = setTimeout(() => finish('unavailable'), 20_000);
    const offs = [
      ad.addAdEventListener(RewardedAdEventType.LOADED, () => {
        clearTimeout(timer);
        ad.show().catch(() => finish('unavailable'));
      }),
      ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
        earned = true;
      }),
      ad.addAdEventListener(AdEventType.CLOSED, () => finish(earned ? 'earned' : 'closed')),
      ad.addAdEventListener(AdEventType.ERROR, () => finish('unavailable')),
    ];
    ad.load();
  });
}

let choosing = false;

/** Settings → "Ad choices": the consent form again, to change what was chosen. */
export async function privacyChoices(): Promise<AdsState | null> {
  // Google loads the form first, so it is easily tapped twice: a second one over the first left the app frozen under it.
  if (choosing) return null;
  choosing = true;
  try {
    const info = await AdsConsent.showPrivacyOptionsForm();
    const state = stateOf(info);
    canRequest = state.ready;
    if (canRequest) await startSdk();
    return state;
  } catch {
    return null;
  } finally {
    choosing = false;
  }
}
