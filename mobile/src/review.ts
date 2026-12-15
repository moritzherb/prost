/*
 * Where "Rate prost" goes: straight to writing a review on the app's store page. Apple's own
 * rating sheet (StoreReview.requestReview) is shown at most a few times a year and never says
 * when it was held back, so a tap on the button could do nothing at all: it's only the fallback
 * when the App Store ID isn't set (EXPO_PUBLIC_APP_STORE_ID, docs/STORE.md).
 */

export function reviewTarget(platform: string, appStoreId: string | null | undefined, androidPackage: string | null | undefined): string | null {
  if (platform === 'ios' && appStoreId && /^\d+$/.test(appStoreId)) return `https://apps.apple.com/app/id${appStoreId}?action=write-review`;
  if (platform === 'android' && androidPackage) return `market://details?id=${encodeURIComponent(androidPackage)}`;
  return null;
}

/** The Play Store page on the web, for a phone without the Play Store app. */
export const playWeb = (androidPackage: string) => `https://play.google.com/store/apps/details?id=${encodeURIComponent(androidPackage)}`;
