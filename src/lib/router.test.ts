import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../testDom';

/** The veil that fades over a screen when the next one is another page. */
const veiled = () => !!document.querySelector('.slide-veil');

describe('the veil between two screens', () => {
  beforeEach(() => {
    vi.resetModules();
    document.querySelector('.slide-veil')?.remove();
    if (!document.getElementById('root')) {
      const root = document.createElement('div');
      root.setAttribute('id', 'root');
      document.body.appendChild(root);
    }
    vi.stubGlobal('HashChangeEvent', class {});
    const at = (hash: string) => (window.location.hash = hash);
    Object.assign(window.history, { state: null, pushState: (_s: unknown, _t: string, h: string) => at(h), replaceState: (_s: unknown, _t: string, h: string) => at(h) });
    at('');
  });

  it('doesn’t cover home when the Hub opens: the Hub is a layer over it', async () => {
    const { navigate, paths } = await import('./router');
    navigate(paths.hub());
    expect(window.location.hash).toBe('#/hub');
    expect(veiled()).toBe(false);
  });

  it('still covers home when a whole new page opens', async () => {
    const { navigate, paths } = await import('./router');
    navigate(paths.settings);
    expect(veiled()).toBe(true);
  });
});
