import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveConfig } from 'vite';
import { previewProblems } from '../../vite.config';
import eas from '../../mobile/eas.json';

/*
 * The test app for phones (EAS profiles `preview` and `testflight`) may only ever talk to staging, and has to stop
 * when it is set up wrong: without the check it was built without a backend, or on production.
 */
const good = eas.build.preview.env as Record<string, string | undefined>;
const SECRET = 'the-value-itself';

afterEach(() => vi.unstubAllEnvs());

describe('what a preview build accepts', () => {
  it('the profile in eas.json as it is', () => {
    expect(good.VITE_SUPABASE_URL).toBe('https://ogbcrkazhvsjiiuxuiay.supabase.co');
    expect(good.VITE_SUPABASE_ANON_KEY).toMatch(/^sb_publishable_/);
    expect(previewProblems(good)).toEqual([]);
    // Google's client ids are public and lead to no service of ours; an empty value is an unset one.
    expect(previewProblems({ ...good, GOOGLE_WEB_CLIENT_ID: 'x', EXPO_PUBLIC_ADMOB_IOS_REWARDED: '' })).toEqual([]);
  });

  it.each([undefined, '', 'https://tjvbycnhkilhvvgmnfki.supabase.co', 'https://ogbcrkazhvsjiiuxuiay.supabase.co.example.com', 'http://ogbcrkazhvsjiiuxuiay.supabase.co'])('not the address %s', (url) => {
    expect(previewProblems({ ...good, VITE_SUPABASE_URL: url }).join()).toContain('VITE_SUPABASE_URL');
  });

  it.each([undefined, '', 'sb_publishable_of_another_project', `sb_secret_${SECRET}`])('not the key %s, and never prints it', (key) => {
    const problems = previewProblems({ ...good, VITE_SUPABASE_ANON_KEY: key }).join();
    expect(problems).toContain('VITE_SUPABASE_ANON_KEY');
    expect(problems).not.toContain(SECRET);
  });

  it.each([
    'VITE_CAPTCHA_PROVIDER',
    'VITE_CAPTCHA_SITE_KEY',
    'VITE_RELAY_SERVERS',
    'VITE_ANYTHING_NEW',
    'ADMOB_IOS_APP_ID',
    'ADMOB_ANDROID_APP_ID',
    'EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL',
    'EXPO_PUBLIC_ADMOB_IOS_REWARDED',
    'EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL',
    'EXPO_PUBLIC_ADMOB_ANDROID_REWARDED',
    'EXPO_PUBLIC_REVENUECAT_IOS_KEY',
    'EXPO_PUBLIC_REVENUECAT_ANDROID_KEY',
  ])('not %s', (name) => {
    const problems = previewProblems({ ...good, [name]: SECRET }).join();
    expect(problems).toContain(name);
    expect(problems).not.toContain(SECRET);
  });
});

describe('which builds are checked', () => {
  const config = (env: Record<string, string | undefined>, mode = 'app') => {
    for (const k of ['EAS_BUILD_PROFILE', 'PROST_BUILD', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) vi.stubEnv(k, env[k]);
    return resolveConfig({ mode, logLevel: 'silent' }, 'build', mode);
  };
  const live = { VITE_SUPABASE_URL: 'https://tjvbycnhkilhvvgmnfki.supabase.co', VITE_SUPABASE_ANON_KEY: 'x' };

  it('a preview build stops, by its EAS profile or by the mark in eas.json alone', async () => {
    await expect(config({ EAS_BUILD_PROFILE: 'preview' })).rejects.toThrow(/Preview build stopped/);
    await expect(config({ PROST_BUILD: 'preview', ...live })).rejects.toThrow(/Preview build stopped/);
    await expect(config({ EAS_BUILD_PROFILE: 'preview', ...good })).resolves.toBeTruthy();
  });

  it('the TestFlight build is the preview build for the store, with a build number of its own', () => {
    // Nothing else set here: the staging address, the key and the mark come from `preview`.
    expect(eas.build.testflight).toEqual({ extends: 'preview', distribution: 'store', autoIncrement: true });
  });

  it.each(['preview', 'testflight', 'a-new-profile', 'Production'])('the profile %s only builds on staging, even without the mark', async (profile) => {
    const { PROST_BUILD: _mark, ...staging } = good;
    await expect(config({ EAS_BUILD_PROFILE: profile })).rejects.toThrow(/Preview build stopped/);
    await expect(config({ EAS_BUILD_PROFILE: profile, ...live })).rejects.toThrow(/Preview build stopped/);
    await expect(config({ EAS_BUILD_PROFILE: profile, ...staging })).resolves.toBeTruthy();
  });

  it('no other build is', async () => {
    for (const env of [{}, live, { EAS_BUILD_PROFILE: 'development' }, { EAS_BUILD_PROFILE: 'production', ...live }]) await expect(config(env)).resolves.toBeTruthy();
    // The website never is, whatever is set.
    await expect(config({ EAS_BUILD_PROFILE: 'preview', ...live }, 'production')).resolves.toBeTruthy();
    expect(Object.keys(eas.build).filter((p) => 'env' in eas.build[p as keyof typeof eas.build])).toEqual(['preview']);
  });
});
