import type { PurchaseResult, StoreProduct } from './purchases';
import type { RewardedResult } from './ads';
import type { Provider, SignInReply } from './signIn';

/*
 * The two sides talk in small JSON messages (the page's half is src/lib/native.ts in the web app).
 */

export interface NativeInfo {
  platform: 'ios' | 'android';
  version: string;
  storeSafe: boolean;
  /** This app can show a rewarded ad (answers `rewarded`). Older apps leave it out. */
  rewarded?: boolean;
}

export type FromPage =
  | { type: 'haptic'; pattern: number[] }
  | { type: 'awake'; on: boolean }
  | { type: 'share'; title: string; text: string; url: string }
  | { type: 'screen'; route: string; playing: boolean }
  | { type: 'break' }
  | { type: 'privacy' }
  | { type: 'open'; url: string }
  | { type: 'exit' }
  | { type: 'reload' }
  | { type: 'ready' }
  /** The page's start-up screen (the turning die) is on screen. */
  | { type: 'boot-shown' }
  | { type: 'bars'; dark: boolean; ground: string | null }
  | { type: 'store'; key: string; value: string | null }
  | { type: 'store-all'; items: Record<string, string> }
  /** What the page keeps for this visit only (sessionStorage): the room it is in. */
  | { type: 'session'; key: string; value: string | null }
  | { type: 'settings' }
  | { type: 'review' }
  | { type: 'icon'; name: string | null }
  | { type: 'products' }
  | { type: 'buy'; product: string }
  | { type: 'restore' }
  | { type: 'manage' }
  | { type: 'identity'; userId: string }
  /** A rewarded ad the player asked for, for this server ticket (answered with `rewarded`). */
  | { type: 'rewarded'; ticket: string; userId: string }
  /** Sign in with Apple or Google: the provider's ID token comes back as `sign-in`. */
  | { type: 'sign-in'; provider: Provider; nonce?: string };

export type ToPage =
  | { type: 'back' }
  | { type: 'ads'; privacyOptions: boolean }
  /** Which app icon shows (null: the first one), and whether this phone can change it. */
  | { type: 'icon'; supported: boolean; current: string | null }
  | { type: 'entitlements'; active: string[] }
  | { type: 'products'; items: StoreProduct[] | null }
  // owned: after a restore, how many entitlements the store reported (absent: it couldn't tell).
  | { type: 'purchase'; product: string | null; result: PurchaseResult; owned?: number }
  | { type: 'identified' }
  /** Whether "Manage subscription" has somewhere to go (see manage.ts). */
  | { type: 'manage'; available: boolean }
  /** Open a page route from a prost:// link (links.ts). */
  | { type: 'route'; path: string }
  /** Which sign-in providers this build and phone offer (sent once the page is ready). */
  | { type: 'sign-in-options'; apple: boolean; google: boolean }
  /** How the rewarded ad ended. Nothing is paid by this: the server waits for AdMob's own callback. */
  | { type: 'rewarded'; ticket: string; result: RewardedResult }
  | SignInReply;

/** A message from the page, checked: anything else is ignored. */
export function parseMessage(data: string): FromPage | null {
  try {
    const msg: unknown = JSON.parse(data);
    if (!msg || typeof msg !== 'object' || typeof (msg as { type?: unknown }).type !== 'string') return null;
    return msg as FromPage;
  } catch {
    return null;
  }
}

/** The script that tells the page what to do with a message (for WebView.injectJavaScript). */
export const toPageScript = (msg: ToPage) => `window.__prostNative && window.__prostNative(${JSON.stringify(msg)}); true;`;

/**
 * Runs in the page before anything else: who it is talking to, the saved copy of its storage
 * (put back only if the page lost its own), and a watch on every storage change. `visit`: the same
 * for sessionStorage, which a new WebView starts without.
 */
export function beforeLoadScript(info: NativeInfo, saved: Record<string, string>, visit: Record<string, string> = {}) {
  // Plain JSON is valid JavaScript (U+2028/2029 included, since ES2019). `<` escaped: inside the page
  // (withScript) a name like "</script>" would end the script.
  const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
  return `(function () {
  window.__PROST_NATIVE__ = ${json(info)};
  var post = function (m) { try { window.ReactNativeWebView.postMessage(JSON.stringify(m)); } catch (e) {} };
  try {
    var ls = window.localStorage, ss = window.sessionStorage, has = false;
    for (var i = 0; i < ls.length; i++) { if (String(ls.key(i)).indexOf('prost:') === 0) { has = true; break; } }
    if (!has) { var saved = ${json(saved)}; for (var k in saved) ls.setItem(k, saved[k]); }
    if (!ss.length) { var visit = ${json(visit)}; for (var v in visit) ss.setItem(v, visit[v]); }
    var S = Storage.prototype, set = S.setItem, rem = S.removeItem, clr = S.clear;
    var told = function (s, k, v) { if (s === ls || s === ss) post({ type: s === ls ? 'store' : 'session', key: String(k), value: v }); };
    S.setItem = function (k, v) { set.call(this, k, v); told(this, k, String(v)); };
    S.removeItem = function (k) { rem.call(this, k); told(this, k, null); };
    S.clear = function () { clr.call(this); if (this === ls) post({ type: 'store-all', items: {} }); };
    window.addEventListener('load', function () {
      var all = {};
      for (var j = 0; j < ls.length; j++) { var key = ls.key(j); all[key] = ls.getItem(key); }
      post({ type: 'store-all', items: all });
    });
  } catch (e) {}
})();
true;`;
}

/** The page with a script of ours before its first one. */
export const withScript = (html: string, script: string) => html.replace('<script', () => `<script>${script}</script><script`);

/** The frames a CAPTCHA puts into the page, if the build has one (docs/CAPTCHA.md). Their links ("Privacy") go to the browser. */
const CAPTCHA_FRAME = /^https:\/\/(challenges\.cloudflare\.com|newassets\.hcaptcha\.com)\//;

/** Only the bundled page itself (and its # screens) opens inside the app; every other link goes to the browser. */
export function isOwnPage(url: string, base: string) {
  if (url === 'about:blank' || url.startsWith('data:') || url.startsWith('blob:') || CAPTCHA_FRAME.test(url)) return true;
  return url.split('#')[0].split('?')[0] === base;
}
