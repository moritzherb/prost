import { isNative } from '../lib/native';
import { onStaging } from '../net/cloud';
import { setTesting } from './store';

/*
 * TEMPORARY, remove before the first release (delete this file, its test, `setTesting` in store.ts,
 * the Settings row, the call in main.tsx and its German string): Premium without buying it. The
 * staging app has it on from the first start, so everything can be tested; the switch in Settings
 * turns it off, to try the locks and the Store. In the website, where no store exists, it starts off.
 * The app on the production server never has it. This opens the app only: what the server checks
 * itself (sharing with a code, the friends' leaderboard, the season's Premium track) it still refuses.
 * The key stays outside "prost:" so a backup doesn't carry it to another phone.
 */
const KEY = 'tester-premium';

export const testerAvailable = !isNative || onStaging;

export function testerPremium(storage: Pick<Storage, 'getItem'> = localStorage): boolean {
  try {
    return (storage.getItem(KEY) ?? (onStaging ? '1' : '0')) === '1';
  } catch {
    return onStaging;
  }
}

/** Premium for testing on this phone or browser, or not; remembered. */
export function setTesterPremium(on: boolean, storage: Pick<Storage, 'setItem'> = localStorage) {
  if (!testerAvailable) return;
  try {
    storage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* private mode: it lasts until the page closes */
  }
  setTesting(on);
}

/** At startup: Premium for testing, unless it is switched off. */
export function restoreTesterPremium() {
  if (testerAvailable) setTesting(testerPremium());
}
