import '../testDom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { show } from '../testDom';

/* Settings, "New phone?": the switch says whether syncing works, and deleting leaves nothing half known. */
const m = vi.hoisted(() => ({ log: [] as string[], sync: { on: true, at: 0, lost: false }, permanent: true }));
const logs = (name: string) => () => void m.log.push(name);
vi.mock('../net/cloud', () => ({ deleteMyData: async () => logs('deleted')(), backUp: async () => '', restore: async () => {}, groupCode: (c: string) => c }));
vi.mock('../net/account', () => ({ useAccount: () => ({ permanent: m.permanent }), refreshAccount: async () => logs('account read again')() }));
vi.mock('../net/accountSync', () => ({ forgetSynced: logs('sync starts over') }));
vi.mock('../net/backupSync', () => ({ backupMade: () => {}, useSync: () => m.sync, setSyncOn: (on: boolean) => m.log.push(`sync ${on}`) }));
vi.mock('../net/social', () => ({ forgetJoined: logs('friends') }));
vi.mock('../progress/season', () => ({ forgetProgress: logs('progress') }));
const { default: CloudBackup } = await import('./CloudBackup');

beforeEach(() => {
  vi.useFakeTimers();
  m.log = [];
  m.sync = { on: true, at: 0, lost: false };
});

describe('Settings, "New phone?"', () => {
  it('shows syncing with the account as off when it has stopped, so that one tap starts it again', async () => {
    m.sync = { on: true, at: 0, lost: true };
    const ui = await show(<CloudBackup />);
    expect(ui.find(/^Sync with my account/)?.getAttribute('aria-checked')).toBe('false');
    ui.tap(/^Sync with my account/);
    expect(m.log).toEqual(['sync true']);
    await ui.close();
  });

  it('after deleting the data, sync starts over and the account is read again (its username is gone)', async () => {
    const ui = await show(<CloudBackup />);
    ui.tap(/^Delete my data on the server/);
    await ui.wait(300);
    ui.tap('Delete');
    await ui.wait(300);
    expect(m.log).toEqual(['deleted', 'sync false', 'friends', 'progress', 'sync starts over', 'account read again']);
    await ui.close();
  });
});
