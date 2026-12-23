import { describe, expect, it } from 'vitest';
import { applyBackup, cleanCode, cloudFail, collectBackup, CloudError, groupCode } from './cloud';

/** localStorage, in memory. */
function memory(init: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(init));
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    clear: () => map.clear(),
  };
}

describe('codes', () => {
  it('reads a typed code: capitals, no spaces or dashes', () => {
    expect(cleanCode(' abcd-efgh-jkmn ')).toBe('ABCDEFGHJKMN');
  });
  it('drops letters no code has (0, O, 1, I, L)', () => {
    expect(cleanCode('A0O1IL2')).toBe('A2');
  });
  it('groups a backup code in fours', () => {
    expect(groupCode('ABCDEFGHJKMN')).toBe('ABCD-EFGH-JKMN');
  });
});

describe('backups', () => {
  const phone = { 'prost:players': '[1]', 'prost:settings': '{}', 'prost:cloud-auth': 'token', 'other-app': 'x' };

  it('takes everything of the app, not the sign-in, not other things', () => {
    expect(collectBackup(memory(phone))).toEqual({ 'prost:players': '[1]', 'prost:settings': '{}' });
  });

  it('brings a backup in: replaces the app’s keys, keeps the sign-in and other things', () => {
    const s = memory({ ...phone, 'prost:stats': 'old' });
    applyBackup({ 'prost:players': '[2]', 'prost:boards': '[]' }, s);
    expect(collectBackup(s)).toEqual({ 'prost:players': '[2]', 'prost:boards': '[]' });
    expect(s.getItem('prost:cloud-auth')).toBe('token');
    expect(s.getItem('other-app')).toBe('x');
  });

  it('ignores what isn’t the app’s in a backup (and the sign-in)', () => {
    const s = memory();
    applyBackup({ 'prost:a': '1', evil: 'x', 'prost:cloud-auth': 'stolen', 'prost:n': 5 }, s);
    expect(collectBackup(s)).toEqual({ 'prost:a': '1' });
    expect(s.getItem('evil')).toBeNull();
    expect(s.getItem('prost:cloud-auth')).toBeNull();
  });

  it('keeps this phone’s private room key and its seat in rooms on this phone', () => {
    const own = { 'prost:room-key': '{"jwk":"secret"}', 'prost:room-id': '"this-phone"' };
    expect(collectBackup(memory({ ...phone, ...own }))).toEqual({ 'prost:players': '[1]', 'prost:settings': '{}' });
    const s = memory(own);
    // A backup made by an older version still holds them.
    applyBackup({ 'prost:players': '[3]', 'prost:room-key': '{"jwk":"old phone"}', 'prost:room-id': '"old-phone"' }, s);
    expect(s.getItem('prost:room-key')).toBe(own['prost:room-key']);
    expect(s.getItem('prost:room-id')).toBe(own['prost:room-id']);
  });

  it('keeps what belongs to this phone’s sign-in out of a backup, and on the phone when one comes in', () => {
    const own = { 'prost:social': '"ABCDEFGH"', 'prost:season': '{"until":1}', 'prost:season-claimed': 'true', 'prost:xp-pending': '["game:1"]', 'prost:backup-sync': '{"on":true}' };
    expect(collectBackup(memory({ ...phone, ...own }))).toEqual({ 'prost:players': '[1]', 'prost:settings': '{}' });
    const s = memory({ 'prost:social': '"NEWPHONE"' });
    applyBackup({ 'prost:players': '[3]', ...own, 'prost:social': '"OLDPHONE"' }, s);
    expect(s.getItem('prost:social')).toBe('"NEWPHONE"');
    expect(s.getItem('prost:xp-pending')).toBeNull();
    expect(s.getItem('prost:players')).toBe('[3]');
  });

  it('a backup that does not fit leaves everything on the phone as it was', () => {
    const s = memory({ ...phone, 'prost:stats': 'mine' });
    const put = s.setItem;
    s.setItem = (k, v) => {
      if (k === 'prost:wallpaper-photo') throw new Error('QuotaExceededError');
      put(k, v);
    };
    const before = collectBackup(s);
    expect(() => applyBackup({ 'prost:players': '[2]', 'prost:wallpaper-photo': 'x'.repeat(100) }, s)).toThrow();
    expect(collectBackup(s)).toEqual(before);
  });

  it('refuses something that is no backup, and changes nothing then', () => {
    const s = memory(phone);
    for (const bad of [null, [], 'x', {}, { evil: 'x' }]) {
      expect(() => applyBackup(bad, s)).toThrow(CloudError);
    }
    expect(collectBackup(s)).toEqual({ 'prost:players': '[1]', 'prost:settings': '{}' });
  });
});

describe('server errors', () => {
  const kind = (error: { code?: string; message?: string }) => {
    try {
      cloudFail(error);
    } catch (e) {
      return (e as CloudError).kind;
    }
  };
  it('names a Premium-only refusal, a limit, and anything else', () => {
    expect(kind({ code: '42501', message: 'premium only' })).toBe('premium');
    expect(kind({ code: '54000' })).toBe('too-big');
    expect(kind({ code: 'XX000' })).toBe('failed');
  });
});
