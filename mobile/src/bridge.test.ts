import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { beforeLoadScript, isOwnPage, withScript } from './bridge';

const PAGE = 'https://moritzherb.github.io/prost/';

describe('what may load inside the app', () => {
  it('the page itself, and the frames of a CAPTCHA', () => {
    for (const url of [PAGE, `${PAGE}#/hub`, 'about:blank', 'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x', 'https://newassets.hcaptcha.com/captcha/v1/x/static/hcaptcha.html#frame=challenge']) {
      expect(isOwnPage(url, PAGE), url).toBe(true);
    }
  });

  it('nothing else, look-alikes and the providers’ own links included', () => {
    for (const url of ['https://example.com/', 'http://challenges.cloudflare.com/x', 'https://challenges.cloudflare.com.evil.test/', 'https://evil.test/https://newassets.hcaptcha.com/', 'https://www.cloudflare.com/privacypolicy/', 'https://www.hcaptcha.com/privacy']) {
      expect(isOwnPage(url, PAGE), url).toBe(false);
    }
  });
});

describe('the start script as part of the page (Android)', () => {
  // The page as the phone gets it: every script of it in order, each ending at its first closing tag, as a browser reads them.
  const run = (html: string, kept: Record<string, string>, visit: Record<string, string> = {}) => {
    class Storage {
      constructor(public items: Record<string, string>) {}
      get length() { return Object.keys(this.items).length; }
      key(i: number) { return Object.keys(this.items)[i] ?? null; }
      setItem(k: string, v: string) { this.items[k] = v; }
      removeItem(k: string) { delete this.items[k]; }
      clear() {}
    }
    const seen: unknown[] = [];
    const posted: unknown[] = [];
    const window: Record<string, unknown> = {
      localStorage: new Storage(kept),
      sessionStorage: new Storage(visit),
      ReactNativeWebView: { postMessage: (m: string) => posted.push(JSON.parse(m)) },
      addEventListener: () => {},
      page: () => seen.push(window.__PROST_NATIVE__),
    };
    for (const [, code] of html.matchAll(/<script(?: type="module")?>([\s\S]*?)<\/script>/g)) runInNewContext(code, { window, Storage });
    return { seen, posted };
  };
  const info = { platform: 'android', version: '1.0.0', storeSafe: true } as const;
  const page = '<!doctype html><html><head><meta charset="UTF-8" /><script type="module">window.page()</script></head></html>';

  it('runs before the page and puts the saved storage back as it was, whatever players typed', () => {
    const saved = { 'prost:players': JSON.stringify(['</script><b>', '<!--<script>', '$& $1 "\'\\ \u2028']) };
    const kept: Record<string, string> = {};
    expect(run(withScript(page, beforeLoadScript(info, saved)), kept)).toEqual({ seen: [info], posted: [] });
    expect(kept).toEqual(saved);
  });

  it('hands over what the page keeps for this visit, and puts it back into a page that has nothing', () => {
    const uses = page.replace('window.page()', "window.sessionStorage.setItem('prost:room', 'AB2C'); window.sessionStorage.removeItem('prost:room-keys'); window.localStorage.setItem('prost:me', 'Mo')");
    expect(run(withScript(uses, beforeLoadScript(info, {})), {}).posted).toEqual([
      { type: 'session', key: 'prost:room', value: 'AB2C' },
      { type: 'session', key: 'prost:room-keys', value: null },
      { type: 'store', key: 'prost:me', value: 'Mo' },
    ]);
    const empty: Record<string, string> = {};
    run(withScript(page, beforeLoadScript(info, {}, { 'prost:room': 'AB2C' })), {}, empty);
    expect(empty).toEqual({ 'prost:room': 'AB2C' });
    // The page's own is newer (loaded again in the same WebView).
    const own = { 'prost:room': 'ZZ22' };
    run(withScript(page, beforeLoadScript(info, {}, { 'prost:room': 'AB2C' })), {}, own);
    expect(own).toEqual({ 'prost:room': 'ZZ22' });
  });

  it('finds its place in the real page: before the first script, after the character set', () => {
    const html = withScript(readFileSync(new URL('../../index.html', import.meta.url), 'utf8'), 'START');
    expect(html.match(/<script[^>]*>/)![0]).toBe('<script>');
    expect(html.indexOf('<script>START</script>')).toBe(html.indexOf('<script'));
    expect(html.indexOf('<meta charset="UTF-8"')).toBeLessThan(html.indexOf('START'));
  });
});
