import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ log: [] as string[], sync: async (): Promise<boolean> => true, came: [] as string[] }));
vi.mock('./accountSync', () => ({
  accountSyncNow: () => (m.log.push('sync'), m.sync()),
  applyPending: () => (m.log.push('put in place'), m.came.splice(0)),
  syncAfterRestore: () => {},
}));
import { SYNC_GAP_MS, cleanSync, due, setSyncOn, syncBeforeLeaving } from './backupSync';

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
    // Synced while the phone's clock was a year ahead: not off for a year now.
    expect(due({ on: true, at: now + 365 * 86_400_000, lost: false }, now)).toBe(true);
  });
});

describe('before signing out', () => {
  beforeEach(async () => {
    m.sync = async () => true;
    m.came = [];
    setSyncOn(true);
    await new Promise((done) => setTimeout(done));
    m.log = [];
  });

  it('sends what is new, and once more if the other phone changed something too', async () => {
    await syncBeforeLeaving();
    expect(m.log).toEqual(['sync', 'put in place']);
    m.log = [];
    m.came = ['prost:players'];
    await syncBeforeLeaving();
    expect(m.log).toEqual(['sync', 'put in place', 'sync']);
  });

  it('does nothing while syncing is off', async () => {
    setSyncOn(false);
    await syncBeforeLeaving();
    expect(m.log).toEqual([]);
  });

  it('never stops the leaving: neither a failure nor a server that doesn’t answer', async () => {
    m.sync = () => Promise.reject(new Error('offline'));
    await syncBeforeLeaving();
    vi.useFakeTimers();
    m.sync = () => new Promise(() => {});
    const done = vi.fn();
    void syncBeforeLeaving().then(done);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(done).toHaveBeenCalled();
    vi.useRealTimers();
  });
});
