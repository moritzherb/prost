import { describe, expect, it } from 'vitest';
import { SYNC_GAP_MS, cleanSync, due } from './backupSync';

describe('cloud sync', () => {
  it('cleans what is stored, off by default', () => {
    expect(cleanSync(null)).toEqual({ on: false, at: 0, lost: false });
    expect(cleanSync({ on: true, at: -5, lost: 'yes' })).toEqual({ on: true, at: 0, lost: false });
    expect(cleanSync({ on: true, at: 1000, lost: true })).toEqual({ on: true, at: 1000, lost: true });
  });

  it('syncs only when on, not lost and the gap has passed', () => {
    const now = 10 * SYNC_GAP_MS;
    expect(due({ on: false, at: 0, lost: false }, now)).toBe(false);
    expect(due({ on: true, at: 0, lost: false }, now)).toBe(true);
    expect(due({ on: true, at: now - SYNC_GAP_MS + 1, lost: false }, now)).toBe(false);
    expect(due({ on: true, at: 0, lost: true }, now)).toBe(false);
  });
});
