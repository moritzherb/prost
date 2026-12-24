import { describe, expect, it } from 'vitest';
// The store app's list as data (mobile/src/links.ts reads the same file).
import HUB_LINKS from '../../mobile/src/hubLinks.json';
import { isHubArea, isHubPath } from './areas';

describe('hub addresses', () => {
  it('knows every area the store app links to (shortcuts, widget)', () => {
    for (const l of HUB_LINKS) expect(isHubArea(l.id)).toBe(true);
  });

  it('knows its pages and nothing else', () => {
    expect(['achievements', 'pass', 'store', 'friends'].every(isHubPath)).toBe(true);
    // An app from before the Store still links to Discover (its widget and shortcuts): the Store opens.
    expect(isHubPath('discover')).toBe(true);
    expect(isHubPath('settings')).toBe(false);
    expect(isHubPath(undefined)).toBe(false);
  });
});
