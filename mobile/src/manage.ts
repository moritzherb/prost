/*
 * Where "Manage subscription" goes. RevenueCat's managementURL when it has one (http(s) only);
 * else, for someone who owns the subscription (`premium`), the store's own subscriptions page;
 * else nowhere, and the page doesn't show the button.
 */

const APPLE = 'https://apps.apple.com/account/subscriptions';
const google = (appId: string) => `https://play.google.com/store/account/subscriptions?package=${encodeURIComponent(appId)}`;

export function manageTarget(url: string | null | undefined, platform: string, owned: string[], appId: string | null | undefined): string | null {
  if (typeof url === 'string' && /^https?:\/\/\S+$/i.test(url)) return url;
  if (!owned.includes('premium')) return null;
  if (platform === 'ios') return APPLE;
  if (platform === 'android' && appId) return google(appId);
  return null;
}
