import { describe, expect, it } from 'vitest';
import { isOwnPage } from './bridge';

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
