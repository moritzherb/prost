/*
 * Sign in with Apple and Google, for the page's accounts (src/net/account.ts in the web app). The
 * store app only fetches the provider's ID token; the page hands it to Supabase, which checks it.
 * Google refuses its sign-in page inside a WebView, so the native SDKs are the only way in the app.
 * The native calls are in nativeSignIn.ts; this file is what can be tested without a phone.
 */

export type Provider = 'apple' | 'google';

export type SignInReply =
  /** `code` (Apple): its one-time code, for letting go of the Apple account when prost's is deleted. */
  | { type: 'sign-in'; provider: Provider; result: 'ok'; token: string; code?: string }
  | { type: 'sign-in'; provider: Provider; result: 'cancelled' | 'error' | 'unavailable' };

export const isProvider = (x: unknown): x is Provider => x === 'apple' || x === 'google';

/** Apple's nonce from the page: the SHA-256 of the page's own random value, in hex. */
export const isNonce = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);

export interface GoogleIds {
  /** The Google Cloud "web" OAuth client id: the audience Supabase checks. */
  web?: string;
  /** The iOS OAuth client id (iOS only). */
  ios?: string;
}

/**
 * Which providers this build offers. Apple: iPhones where the system says it is available. Google:
 * only with the client ids set at build time (and on iOS its own id too).
 */
export function signInOptions(platform: string, appleAvailable: boolean, google: GoogleIds) {
  const id = (v: string | undefined) => typeof v === 'string' && /\.apps\.googleusercontent\.com$/.test(v);
  return {
    apple: platform === 'ios' && appleAvailable,
    google: id(google.web) && (platform === 'android' || (platform === 'ios' && id(google.ios))),
  };
}
