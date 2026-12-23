import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { HUB_LINKS, linkRoute } from './links';

const plugin = createRequire(import.meta.url)('../plugins/withHubLinks.js') as {
  (config: object): { mods: { android: { manifest: (c: object) => Promise<{ modResults: Manifest }> } } };
  AREAS: { id: string; en: string }[];
  patchSceneDelegate: (src: string) => string;
};

type Tag = { $: Record<string, string>; 'meta-data'?: Tag[] };
type Manifest = { manifest: { application: { activity: Tag[]; 'activity-alias': Tag[] }[] } };

describe('links into the app', () => {
  it('opens the Hub and its areas', () => {
    expect(linkRoute('prost://hub')).toBe('/hub');
    expect(linkRoute('prost://hub/')).toBe('/hub');
    expect(linkRoute('prost://hub/friends')).toBe('/hub/friends');
    expect(linkRoute('prost://hub/game-nights/')).toBe('/hub/game-nights');
  });

  it('opens a room’s join screen, with the host’s fingerprint if the link has one', () => {
    expect(linkRoute('prost://join/AB2C')).toBe('/join/AB2C');
    expect(linkRoute('prost://join/AB2C.ABCDEFGH23456789')).toBe('/join/AB2C.ABCDEFGH23456789');
  });

  it('ignores anything else', () => {
    for (const url of [null, undefined, '', 'https://example.com', 'prost://play/kings-cup', 'prost://hub/../settings', 'prost://hub/FRIENDS', 'prost://hub/a/b', 'prost://hub/friends?x=1', 'javascript:alert(1)', 'prost://join', 'prost://join/AB', 'prost://join/AB2C.x', 'prost://join/AB2C/../../settings', 'https://moritzherb.github.io/prost/#/join/AB2C']) {
      expect(linkRoute(url)).toBeNull();
    }
  });
});

describe('android shortcuts, widget and iOS quick actions', () => {
  it('open the same Hub areas as the app lists, each a link the app routes', () => {
    expect(plugin.AREAS.map((a) => [a.id, a.en])).toEqual(HUB_LINKS.map((a) => [a.id, a.label]));
    for (const a of plugin.AREAS) expect(linkRoute(`prost://hub/${a.id}`)).toBe(`/hub/${a.id}`);
  });
});

describe('android launcher shortcuts', () => {
  it('hang on every entry of the launcher: with the icons to choose from, that is an alias for each, not the activity', async () => {
    // As expo-alternate-app-icons leaves it, whose change runs before this one.
    const modResults = {
      manifest: {
        application: [
          {
            $: { 'android:name': '.MainApplication' },
            activity: [{ $: { 'android:name': '.MainActivity' } }],
            'activity-alias': ['Default', 'Pink'].map((icon) => ({ $: { 'android:name': `.MainActivity${icon}`, 'android:targetActivity': '.MainActivity' } })),
          },
        ],
      },
    };
    const config = plugin({ name: 'prost', slug: 'prost', android: { package: 'com.example.prost' } });
    const { manifest } = (await config.mods.android.manifest({ ...config, modResults, modRequest: { platform: 'android', modName: 'manifest' } })).modResults;
    const app = manifest.application[0];
    for (const entry of [...app.activity, ...app['activity-alias']]) {
      expect(entry['meta-data'], entry.$['android:name']).toEqual([{ $: { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/prost_shortcuts' } }]);
    }
  });
});

describe('iOS quick actions', () => {
  const template = 'class SceneDelegate: ExpoAppSceneDelegate {\n  // Extension point for config plugins.\n}\n';

  it('patches the SceneDelegate once, so a second prebuild run changes nothing', () => {
    const once = plugin.patchSceneDelegate(template);
    expect(once).toContain('props["quickAction"] = quickAction');
    expect(once).toContain('url.scheme == "prost"');
    expect(plugin.patchSceneDelegate(once)).toBe(once);
  });

  it('fails the build instead of silently dropping quick actions when the template changes', () => {
    expect(() => plugin.patchSceneDelegate('class SceneDelegate {}')).toThrow(/Extension point/);
  });
});
