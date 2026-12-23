import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

type Config = { plugins: (string | [string, object])[]; mods: { ios: { infoPlist: (c: object) => Promise<{ modResults: object }> } } };
const { withPlugins } = createRequire(import.meta.url)('expo/config-plugins') as { withPlugins: (c: object, p: Config['plugins']) => Config };
const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const name = (p: Config['plugins'][number]) => (Array.isArray(p) ? p[0] : p);

/** The app's Info.plist as the plugins leave it, for one EAS profile (none: a build on this Mac). */
async function infoPlist(profile: string | undefined) {
  vi.stubEnv('EAS_BUILD_PROFILE', profile);
  vi.resetModules();
  const { default: config } = (await import('../app.config')) as unknown as { default: Config };
  // The icons' plugin writes into its own package: not here. The dev client's Expo adds by itself when it isn't listed.
  const plugins = config.plugins.filter((p) => name(p) !== 'expo-alternate-app-icons');
  if (!plugins.some((p) => name(p) === 'expo-dev-client')) plugins.push('expo-dev-client');
  const built = withPlugins({ ...config, _internal: { projectRoot } }, plugins);
  return JSON.stringify((await built.mods.ios.infoPlist({ ...built, modResults: {}, modRequest: { platform: 'ios', modName: 'infoPlist', projectRoot } })).modResults);
}

afterEach(() => vi.unstubAllEnvs());

describe("Expo's dev client", () => {
  it.each(['preview', 'testflight', 'production'])('leaves nothing in the %s build: no local network text of its own, no scheme', async (profile) => {
    const plist = await infoPlist(profile);
    expect(plist).toContain('prost://hub/friends');
    expect(plist).toContain('Allow tracking');
    expect(plist).not.toMatch(/Expo Dev Launcher|_expo\._tcp|exp\+prost/);
  });

  it.each(['development', undefined])('keeps what it needs in a development build (%s)', async (profile) => {
    const plist = await infoPlist(profile);
    for (const needed of ['Expo Dev Launcher', '_expo._tcp', 'exp+prost']) expect(plist).toContain(needed);
  });
});
