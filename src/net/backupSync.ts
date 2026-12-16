import { useSyncExternalStore } from 'react';
import { load, save } from '../lib/storage';
import { accountSyncNow } from './accountSync';
import { CloudError, cloudFail, cloudOn, collectBackup, PHONE_ONLY, signedIn } from './cloud';

/**
 * Cloud Sync: once this phone has a backup code, keep that backup up to date (same code) whenever
 * the app goes to the background, at most every few minutes. Off by default.
 * `lost`: the server has no backup for this phone (restored from another phone, or deleted): make a code first.
 */
export interface SyncState {
  on: boolean;
  at: number;
  lost: boolean;
}

const KEY = 'backup-sync';
export const SYNC_GAP_MS = 10 * 60_000;

export function cleanSync(raw: unknown): SyncState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { on: r.on === true, at: typeof r.at === 'number' && Number.isFinite(r.at) && r.at > 0 ? r.at : 0, lost: r.lost === true };
}

export const due = (s: SyncState, now: number) => s.on && !s.lost && now - s.at >= SYNC_GAP_MS;

const listeners = new Set<() => void>();
let current = cleanSync(load(KEY, null));
const set = (next: SyncState) => {
  current = next;
  save(KEY, next);
  listeners.forEach((l) => l());
};
export const useSync = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => current,
  );

/** Turn syncing on (and sync right away) or off. */
export function setSyncOn(on: boolean) {
  set({ ...current, on, lost: false });
  if (on) void syncNow().catch(() => undefined);
}

/** A new backup code was just made: the backup is fresh, and syncing (if on) works again. */
export const backupMade = () => set({ ...current, at: Date.now(), lost: false });

let running: Promise<void> | null = null;
/** Put this phone's data into its backup now; for an account, sync it key by key instead (net/accountSync.ts). */
export function syncNow(): Promise<void> {
  running ??= (async () => {
    try {
      const at = Date.now();
      if (await accountSyncNow(PHONE_ONLY)) return set({ ...current, at, lost: false });
      const sb = await signedIn();
      const { data, error } = await sb.rpc('sync_backup', { p_data: collectBackup() });
      if (error) cloudFail(error);
      set(data === true ? { ...current, at, lost: false } : { ...current, lost: true });
      if (data !== true) throw new CloudError('not-found');
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Started once with the app: sync when due, on the way to the background and back (an account's other phones' changes come in on return). */
export function watchBackupSync() {
  if (!cloudOn || typeof document === 'undefined') return;
  const tick = () => {
    if (due(current, Date.now())) void syncNow().catch(() => undefined);
  };
  document.addEventListener('visibilitychange', tick);
  tick();
}
