import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  os: 'android',
  calls: [] as string[],
  signOut: async (): Promise<null> => null,
  google: async (): Promise<unknown> => ({ type: 'success', data: { idToken: 'token' } }),
  apple: async (_o: { nonce?: string }): Promise<unknown> => null,
}));
vi.mock('react-native', () => ({ Platform: { get OS() { return m.os; } } }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { googleWebClientId: '1-a.apps.googleusercontent.com' } } } }));
vi.mock('expo-apple-authentication', () => ({ isAvailableAsync: async () => true, signInAsync: (o: { nonce?: string }) => m.apple(o), AppleAuthenticationScope: {} }));
vi.mock('@react-native-google-signin/google-signin', () => ({
  statusCodes: { SIGN_IN_CANCELLED: '12501' },
  GoogleSignin: {
    configure: () => void m.calls.push('configure'),
    hasPlayServices: async () => true,
    signOut: () => (m.calls.push('signOut'), m.signOut()),
    signIn: () => (m.calls.push('signIn'), m.google()),
  },
}));
import { nativeSignIn } from './nativeSignIn';

describe('signing in with Google', () => {
  beforeEach(() => Object.assign(m, { os: 'android', calls: [], signOut: async () => null, google: async () => ({ type: 'success', data: { idToken: 'token' } }) }));

  it('asks which account every time: the phone may have another person’s from the last time', async () => {
    expect(await nativeSignIn('google')).toEqual({ type: 'sign-in', provider: 'google', result: 'ok', token: 'token' });
    expect(m.calls).toEqual(['configure', 'signOut', 'signIn']);
  });

  it('goes on when forgetting the last account fails', async () => {
    m.signOut = async () => Promise.reject(new Error('no connection'));
    expect(await nativeSignIn('google')).toMatchObject({ result: 'ok' });
  });

  it('tells backing out from a failure', async () => {
    const answers: [() => Promise<unknown>, string][] = [
      [async () => ({ type: 'cancelled', data: null }), 'cancelled'],
      [async () => Promise.reject(Object.assign(new Error(), { code: '12501' })), 'cancelled'],
      [async () => Promise.reject(Object.assign(new Error(), { code: 'PLAY_SERVICES_NOT_AVAILABLE' })), 'error'],
      [async () => ({ type: 'success', data: { idToken: null } }), 'error'],
    ];
    for (const [google, result] of answers) {
      m.google = google;
      expect(await nativeSignIn('google')).toEqual({ type: 'sign-in', provider: 'google', result });
    }
  });
});

describe('signing in with Apple', () => {
  beforeEach(() => Object.assign(m, { os: 'ios' }));

  it('hands the page’s nonce to Apple, and the token and one-time code back', async () => {
    m.apple = async (o) => (m.calls.push(`nonce ${o.nonce}`), { identityToken: 'token', authorizationCode: 'once' });
    m.calls = [];
    expect(await nativeSignIn('apple', 'hash')).toEqual({ type: 'sign-in', provider: 'apple', result: 'ok', token: 'token', code: 'once' });
    expect(m.calls).toEqual(['nonce hash']);
  });

  it('tells backing out from a failure, and is not there on Android', async () => {
    m.apple = async () => Promise.reject(Object.assign(new Error(), { code: 'ERR_REQUEST_CANCELED' }));
    expect(await nativeSignIn('apple')).toMatchObject({ result: 'cancelled' });
    m.apple = async () => Promise.reject(Object.assign(new Error(), { code: 'ERR_REQUEST_FAILED' }));
    expect(await nativeSignIn('apple')).toMatchObject({ result: 'error' });
    m.apple = async () => ({ identityToken: null });
    expect(await nativeSignIn('apple')).toMatchObject({ result: 'error' });
    m.os = 'android';
    expect(await nativeSignIn('apple')).toMatchObject({ result: 'unavailable' });
  });
});
