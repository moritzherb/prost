import * as AppleAuthentication from 'expo-apple-authentication';
import Constants from 'expo-constants';
import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';
import { Platform } from 'react-native';
import { signInOptions, type GoogleIds, type Provider, type SignInReply } from './signIn';

// Set at build time (app.config.ts, from the environment); absent means Google is not offered.
const googleIds = (): GoogleIds => {
  const extra = (Constants.expoConfig?.extra ?? {}) as { googleWebClientId?: string; googleIosClientId?: string };
  return { web: extra.googleWebClientId, ios: extra.googleIosClientId };
};

export async function availableSignIn() {
  const apple = Platform.OS === 'ios' ? await AppleAuthentication.isAvailableAsync().catch(() => false) : false;
  return signInOptions(Platform.OS, apple, googleIds());
}

const code = (e: unknown) => (e as { code?: unknown } | null)?.code;

/** The provider's ID token, or why there is none. `nonce` (Apple): the hash the page made; the page keeps the raw value for Supabase. */
export async function nativeSignIn(provider: Provider, nonce?: string): Promise<SignInReply> {
  const reply = (result: 'cancelled' | 'error' | 'unavailable'): SignInReply => ({ type: 'sign-in', provider, result });
  const options = await availableSignIn();
  if (!options[provider]) return reply('unavailable');
  try {
    if (provider === 'apple') {
      const c = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
        nonce,
      });
      return c.identityToken ? { type: 'sign-in', provider, result: 'ok', token: c.identityToken, code: c.authorizationCode ?? undefined } : reply('error');
    }
    const ids = googleIds();
    GoogleSignin.configure({ webClientId: ids.web, iosClientId: Platform.OS === 'ios' ? ids.ios : undefined });
    if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Android goes on as the last account without asking, on a shared phone somebody else's.
    await GoogleSignin.signOut().catch(() => {});
    const r = await GoogleSignin.signIn();
    if (r.type !== 'success') return reply('cancelled');
    return r.data.idToken ? { type: 'sign-in', provider, result: 'ok', token: r.data.idToken } : reply('error');
  } catch (e) {
    if (code(e) === 'ERR_REQUEST_CANCELED' || code(e) === statusCodes.SIGN_IN_CANCELLED) return reply('cancelled');
    return reply('error');
  }
}
