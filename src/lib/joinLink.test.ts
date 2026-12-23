import { afterEach, describe, expect, it, vi } from 'vitest';
import { webUrl } from '../../vite.config';
import { joinLink } from './router';

const at = (url: string) => vi.stubGlobal('window', { location: new URL(url) });
afterEach(() => vi.unstubAllGlobals());

const PRODUCTION = 'https://moritzherb.github.io/prost/';

describe('where room links lead', () => {
  it('the store app on the production backend, or on none, is the website', () => {
    for (const backend of [undefined, '', 'https://tjvbycnhkilhvvgmnfki.supabase.co', 'https://tjvbycnhkilhvvgmnfki.supabase.co/']) expect(webUrl(backend)).toBe(PRODUCTION);
  });

  it('on any other backend it is an address that cannot exist', () => {
    for (const backend of ['https://ogbcrkazhvsjiiuxuiay.supabase.co', 'http://localhost:54321', 'https://tjvbycnhkilhvvgmnfki.supabase.co.example.com'])
      expect(new URL(webUrl(backend)).hostname, backend).toMatch(/\.invalid$/);
  });

  it('a staging room opens the app, a production or web room the page it runs on', () => {
    at(webUrl('https://ogbcrkazhvsjiiuxuiay.supabase.co'));
    expect(joinLink('AB2C')).toBe('prost://join/AB2C');
    expect(joinLink('AB2C', 'ABCDEFGH23456789')).toBe('prost://join/AB2C.ABCDEFGH23456789');
    at(PRODUCTION);
    expect(joinLink('AB2C', 'ABCDEFGH23456789')).toBe(`${PRODUCTION}#/join/AB2C.ABCDEFGH23456789`);
    at('http://localhost:4173/');
    expect(joinLink('AB2C')).toBe('http://localhost:4173/#/join/AB2C');
  });
});
