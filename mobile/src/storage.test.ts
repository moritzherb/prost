import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { beforeLoadScript } from './bridge';

/*
 * The TestFlight app on staging and the store app have the same bundle id: one replaces the other
 * and finds its files. Each has a page address, and so a page storage, of its own.
 */
const STAGING = 'https://staging.prost.invalid/';
const PRODUCTION = 'https://moritzherb.github.io/prost/';
const disk = vi.hoisted(() => new Map<string, string>());
vi.mock('expo-file-system', () => ({
  Paths: { document: 'documents' },
  File: class {
    path: string;
    constructor(...parts: string[]) {
      this.path = parts.join('/');
    }
    get exists() {
      return disk.has(this.path);
    }
    create() {
      disk.set(this.path, '');
    }
    textSync() {
      return disk.get(this.path);
    }
    writeSync(text: string) {
      disk.set(this.path, text);
    }
  },
}));

/** Install the app built for this page and start it: what its page finds in its storage, if that is empty. */
async function start(webUrl: string, plays: Record<string, string> = {}) {
  vi.resetModules();
  vi.doMock('../web/html', () => ({ default: '', webUrl }));
  const storage = await import('./storage');
  const page = new Map<string, string>();
  class Storage {
    get length() {
      return page.size;
    }
    key(i: number) {
      return [...page.keys()][i] ?? null;
    }
    getItem(k: string) {
      return page.get(k) ?? null;
    }
    setItem(k: string, v: string) {
      page.set(k, v);
    }
    removeItem(k: string) {
      page.delete(k);
    }
    clear() {
      page.clear();
    }
  }
  const window = { localStorage: new Storage(), sessionStorage: new Storage(), addEventListener: () => {} };
  runInNewContext(beforeLoadScript({ platform: 'ios', version: '1', storeSafe: true }, storage.loadSaved()), { window, Storage });
  const found = Object.fromEntries(page);
  for (const [k, v] of Object.entries(plays)) storage.setItem(k, v);
  storage.flush();
  return found;
}

afterEach(() => disk.clear());

describe('the saved copy of the page’s storage', () => {
  const old = { 'prost:session-finish': '[{"id":"staging"}]', 'prost:merge-pending': '{"ticket":"staging"}', 'prost:cloud-auth-staging': '{"user":"staging"}', 'prost:players': '["Ann"]' };

  it('comes back when the page lost its own', async () => {
    for (const url of [STAGING, PRODUCTION]) {
      await start(url, { 'prost:players': '["Ann"]' });
      expect(await start(url)).toEqual({ 'prost:players': '["Ann"]' });
      disk.clear();
    }
  });

  it('never goes from a staging app to the store app that replaces it, nor back', async () => {
    await start(STAGING, old);
    expect(await start(PRODUCTION, { 'prost:cloud-auth': '{"user":"real"}' })).toEqual({});
    expect(await start(STAGING)).toEqual(old);
    expect(await start(PRODUCTION)).toEqual({ 'prost:cloud-auth': '{"user":"real"}' });
  });

  it('left by an older staging app in the store app’s file is not used', async () => {
    disk.set('documents/web-storage.json', JSON.stringify(old));
    expect(await start(PRODUCTION)).toEqual({});
  });

  it('of the store app stays in the file it always had', async () => {
    await start(PRODUCTION, { 'prost:players': '["Ann"]' });
    expect([...disk.keys()]).toEqual(['documents/web-storage.json']);
  });
});
