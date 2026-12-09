import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { HUB_LINKS, linkRoute } from './links';

const plugin = createRequire(import.meta.url)('../plugins/withHubLinks.js') as {
  AREAS: { id: string; en: string }[];
  patchSceneDelegate: (src: string) => string;
};

describe('links into the app', () => {
  it('opens the Hub and its areas', () => {
    expect(linkRoute('prost://hub')).toBe('/hub');
    expect(linkRoute('prost://hub/')).toBe('/hub');
    expect(linkRoute('prost://hub/friends')).toBe('/hub/friends');
    expect(linkRoute('prost://hub/game-nights/')).toBe('/hub/game-nights');
  });

  it('ignores anything else', () => {
    for (const url of [null, undefined, '', 'https://example.com', 'prost://play/kings-cup', 'prost://hub/../settings', 'prost://hub/FRIENDS', 'prost://hub/a/b', 'prost://hub/friends?x=1', 'javascript:alert(1)']) {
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
