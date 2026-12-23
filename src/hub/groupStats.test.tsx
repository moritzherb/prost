import { phone, show } from '../testDom';
import { expect, it, vi } from 'vitest';
import type { BoardRow } from '../net/social';

/* A group's stats that arrive late belong to that group only, not to the one opened since. */
const m = vi.hoisted(() => ({ boards: {} as Record<string, (rows: unknown) => void> }));
const group = (id: string, name: string) => ({ id, name, code: 'ABCDEF', mine: false, members: [] });
vi.mock('./Stories', () => ({ default: () => null, ago: () => '' }));
vi.mock('../net/account', () => ({ useAccount: () => ({ permanent: false }), refreshAccount: async () => undefined }));
vi.mock('../premium/catalog', async (real) => ({ ...(await real<object>()), useFeature: () => ({ unlocked: true, gate: (f: unknown) => f }) }));
vi.mock('../net/social', async (real) => ({
  ...(await real<object>()),
  socialMe: async () => ({ handle: 'ABCD1234', name: '', color: '', username: null, showActivity: true, showStats: true, showOnline: true }),
  listFriends: async () => [],
  feed: async () => [],
  publishStats: async () => undefined,
  friendsBoard: async () => [],
  myGroups: async () => [group('a', 'Flat'), group('b', 'Football')],
  groupBoard: (id: string) => new Promise((yes) => (m.boards[id] = yes)),
}));
const { default: Social } = await import('./Social');

it('stats of a group closed meanwhile never show in the group opened after it', async () => {
  vi.useFakeTimers();
  phone.clear();
  const row = (name: string): BoardRow => ({ handle: name, name, color: '#fff', mine: false, total: 3, played: {} }) as never;
  const ui = await show(<Social />);
  await ui.wait(50);
  ui.tap(/^Flat/);
  await ui.wait(50);
  ui.tap('Done');
  await ui.wait(300);
  ui.tap(/^Football/);
  m.boards.b([row('Ben of Football')]);
  await ui.wait(50);
  m.boards.a([row('Ann of Flat')]);
  await ui.wait(50);
  expect(ui.text()).toContain('Ben of Football');
  expect(ui.text()).not.toContain('Ann of Flat');
  await ui.close();
});
