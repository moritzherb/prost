import { isNative } from '../lib/native';
import { applyNative } from './store';

/*
 * TEMPORARY, remove before the first release (delete this file, its test, the Settings row, the
 * call in main.tsx and its German string): lets the owner try Premium in the website, where no
 * store exists. Browser only: the store app never reads it. The key stays outside "prost:" so a
 * backup doesn't carry it to another phone.
 */
const KEY = 'tester-premium';

export const testerAvailable = !isNative;

export function testerPremium(storage: Pick<Storage, 'getItem'> = localStorage): boolean {
  try {
    return storage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** Own Premium (or nothing) for this browser; remembered. */
export function setTesterPremium(on: boolean, storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage) {
  if (!testerAvailable) return;
  try {
    if (on) storage.setItem(KEY, '1');
    else storage.removeItem(KEY);
  } catch {
    /* private mode: it lasts until the page closes */
  }
  applyNative({ active: on ? ['premium'] : [] });
}

/** At startup: bring the remembered switch back. */
export function restoreTesterPremium() {
  if (testerAvailable && testerPremium()) applyNative({ active: ['premium'] });
}
