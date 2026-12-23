import { applyNative } from '../premium/store';
import { closeTop } from './layers';

/*
 * The store app (mobile/, React Native) shows this same web app in a WebView. Before the page loads
 * it sets window.__PROST_NATIVE__; from then on the two talk in small JSON messages. The page asks
 * for what a WebView can't do well (real haptics on iPhones, keeping the screen on, the share sheet,
 * ads at a natural pause), and the app tells the page about the Android back button.
 *
 * In a plain browser none of this exists and every function here does nothing.
 */

export interface NativeInfo {
  platform: 'ios' | 'android';
  /** The store app's version, e.g. "1.0.0". */
  version: string;
  /** Leave out what the app stores don't take (tobacco). */
  storeSafe: boolean;
  /** The app can show a rewarded ad (older store apps leave it out). */
  rewarded?: boolean;
}

export type ToNative =
  /** A vibration pattern like navigator.vibrate takes: on, off, on, … in ms. */
  | { type: 'haptic'; pattern: number[] }
  | { type: 'awake'; on: boolean }
  | { type: 'share'; title: string; text: string; url: string }
  /** Which screen is showing (a running game or not). */
  | { type: 'screen'; route: string; playing: boolean }
  /** A natural pause: a game just ended. The app may show an ad here (it decides how often). */
  | { type: 'break' }
  /** Open the ad privacy choices (the consent form). */
  | { type: 'privacy' }
  /** Open a link in the phone's browser. */
  | { type: 'open'; url: string }
  /** The back button on the home screen: close the app. */
  | { type: 'exit' }
  /** Start the page again (after a backup was brought in). */
  | { type: 'reload' }
  | { type: 'ready' }
  /** The page is drawn under the clock and home indicator: the clock reads light (`dark`: the page is dark there) or dark, and the page's own ground colour (#rrggbb). */
  | { type: 'bars'; dark: boolean; ground: string | null }
  /** Open this app's page in the phone's settings (language, notifications). */
  | { type: 'settings' }
  /** Ask for a rating in the App Store or Google Play. */
  | { type: 'review' }
  /** Change the app's icon on the home screen (null: the first one). */
  | { type: 'icon'; name: string | null }
  /** Premium: the store's products (answered with `products`). */
  | { type: 'products' }
  /** Buy one of them (answered with `purchase`, then `entitlements` when it changed). */
  | { type: 'buy'; product: string }
  /** Restore Purchases (answered with `purchase` 'restored' or 'error', then `entitlements`). */
  | { type: 'restore' }
  /** Open the store's subscription management. */
  | { type: 'manage' }
  /** Who buys: this phone's backend user id, so purchases reach the server under it. */
  | { type: 'identity'; userId: string }
  /** A rewarded ad the player asked for, for this server ticket (answered with `rewarded`). */
  | { type: 'rewarded'; ticket: string; userId: string }
  /** Sign in with Apple or Google (answered with `sign-in`). Apple's `nonce` is the SHA-256 (hex) of the page's own random value. */
  | { type: 'sign-in'; provider: 'apple' | 'google'; nonce?: string };

/** A product as the store describes it: its price and period are the store's, never ours. */
export interface StoreProduct {
  id: string;
  title: string;
  /** Localized by the store, e.g. "4,99 €". */
  price: string;
  /** ISO 8601 for subscriptions ("P1M"), absent for one-time purchases. */
  period?: string;
  /** A Dice Coin package: sold on the Dice Coins page, never in the Premium sheet. */
  coins?: true;
}

const isProduct = (x: unknown): x is StoreProduct => {
  const p = x as StoreProduct | null;
  return (
    !!p &&
    typeof p === 'object' &&
    [p.id, p.title, p.price].every((v) => typeof v === 'string') &&
    (p.period === undefined || typeof p.period === 'string') &&
    (p.coins === undefined || p.coins === true)
  );
};

/** Whether a store product id is a Dice Coin package, as far as the store app said so. */
export const isCoinPack = (id: string | null) => !!id && !!storeProducts?.some((p) => p.id === id && p.coins);

/** The `products` message's items, checked: a list of well-formed products, else null (none). */
export const productsFrom = (items: unknown): StoreProduct[] | null => (Array.isArray(items) ? items.filter(isProduct) : null);

export type PurchaseResult = 'ok' | 'cancelled' | 'pending' | 'error' | 'restored';

export type FromNative =
  | { type: 'back' }
  | { type: 'ads'; privacyOptions: boolean }
  | { type: 'icon'; supported: boolean; current: string | null }
  /** Everything this user owns now (the whole list; replaces the last one). */
  | { type: 'entitlements'; active: string[] }
  /** null: the store has nothing configured (or can't be reached). */
  | { type: 'products'; items: StoreProduct[] | null }
  // owned: after a restore, how many entitlements the store reported (absent: it couldn't tell).
  | { type: 'purchase'; product: string | null; result: PurchaseResult; owned?: number }
  /** The store app now buys as the user sent with `identity`. */
  | { type: 'identified' }
  /** Whether "Manage subscription" has somewhere to go (a store page for this user's subscription). */
  | { type: 'manage'; available: boolean }
  /** A prost:// link opened the app (widget, launcher shortcut): its page route. */
  | { type: 'route'; path: string }
  /** Which sign-in providers the store app offers on this phone. */
  | { type: 'sign-in-options'; apple: boolean; google: boolean }
  /** How a rewarded ad ended. Paying is the server's, after AdMob's own callback. */
  | { type: 'rewarded'; ticket: string; result: 'earned' | 'closed' | 'unavailable' }
  /** The provider's ID token (only with result 'ok'), for the page to give Supabase; Apple's one-time `code`, for deleting the account. */
  | { type: 'sign-in'; provider: 'apple' | 'google'; result: 'ok' | 'cancelled' | 'error' | 'unavailable'; token?: string; code?: string };

declare global {
  interface Window {
    __PROST_NATIVE__?: NativeInfo;
    /** The app calls this with its messages. */
    __prostNative?: (msg: FromNative) => void;
    ReactNativeWebView?: { postMessage(msg: string): void };
  }
}

export const native: NativeInfo | null = typeof window !== 'undefined' ? (window.__PROST_NATIVE__ ?? null) : null;
export const isNative = native != null;
/** The store app: no tobacco on any field or card. */
export const storeSafe = !!native?.storeSafe;

export function toNative(msg: ToNative) {
  if (!isNative) return;
  try {
    window.ReactNativeWebView?.postMessage(JSON.stringify(msg));
  } catch {
    /* the app is gone (closing) */
  }
}

const listeners = new Set<(msg: FromNative) => void>();
/** Hear what the app says; returns the way to stop listening. */
export function onNative(fn: (msg: FromNative) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** Whether the app offers the ad privacy choices (only where the law asks for them, e.g. in the EU). */
export let privacyOptions = false;

/**
 * The Android back button, as the thumb would do it: close an open sheet, else press the
 * escape button top-left (in a game that asks before ending it), else on the home screen close
 * the app.
 */
export function goBack(home: boolean) {
  // Shot-o-Clock holds everything under it (shot/ShotOClock.tsx): only its own way out counts, if it has one.
  const shot = document.querySelector('.shot, .shot-wait');
  if (shot) {
    (shot.querySelector<HTMLElement>('.shot-ask .quiet') ?? shot.querySelector<HTMLElement>('.shot-x'))?.click();
    return 'shot';
  }
  // Sheets, alerts, home's own layers: the one on top (lib/layers.ts).
  if (closeTop()) return 'sheet';
  const escape = document.querySelector<HTMLButtonElement>('.top-bar .top-bar-side:not(.right) .round-btn');
  if (escape) {
    escape.click();
    return 'escape';
  }
  if (home) {
    toNative({ type: 'exit' });
    return 'exit';
  }
  history.back();
  return 'history';
}

/** The app's icon on the home screen (store app): whether it can change, and which one shows. */
/** The store's products, as last heard (undefined: not asked yet, null: none configured). */
export let storeProducts: StoreProduct[] | null | undefined;

export let appIcon: { supported: boolean; current: string | null } = { supported: false, current: null };

/** "Manage subscription" has somewhere to go (as last heard from the store app). */
export let canManage = false;

if (isNative) {
  window.__prostNative = (msg) => {
    if (msg.type === 'ads') privacyOptions = msg.privacyOptions;
    if (msg.type === 'icon') appIcon = { supported: msg.supported, current: msg.current };
    if (msg.type === 'entitlements') applyNative(msg);
    if (msg.type === 'products') storeProducts = productsFrom(msg.items);
    if (msg.type === 'manage') canManage = msg.available === true;
    if (msg.type === 'route' && isLinkRoute(msg.path)) window.location.hash = msg.path;
    if (msg.type === 'back') {
      const hash = window.location.hash.replace(/^#/, '');
      goBack(hash === '' || hash === '/');
    }
    listeners.forEach((fn) => fn(msg));
  };
  document.documentElement.classList.add('native', `native-${native!.platform}`);
}

/** Routes a prost:// link may open: the Hub and its pages (the Hub shows itself for an unknown one), and a room's join screen. */
export const isLinkRoute = (path: unknown): path is string => typeof path === 'string' && /^\/(hub(\/[a-z-]{1,24})?|join\/[A-Za-z0-9]{4}(\.[A-Za-z0-9]{16})?)$/.test(path);

const playing = (hash: string) => /^#\/(play|online)\//.test(hash);

/** Tell the app which screen shows, and when a game has just ended (a natural pause). */
export function watchScreens() {
  let last = window.location.hash;
  const report = () => {
    const now = window.location.hash;
    toNative({ type: 'screen', route: now.replace(/^#/, '') || '/', playing: playing(now) });
    if (playing(last) && !playing(now)) toNative({ type: 'break' });
    last = now;
  };
  window.addEventListener('hashchange', report);
  report();
}
