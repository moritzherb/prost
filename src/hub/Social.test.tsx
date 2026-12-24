import { phone, show } from '../testDom';
import { beforeEach, expect, it, vi } from 'vitest';

/* The Friends page: your code, adding someone, requests, the friends, and two rows. Nothing else. */
const m = vi.hoisted(() => ({ permanent: true, joined: 'ABCDEFGH' as string | null, friends: [] as object[], calls: [] as unknown[][], down: false }));
const logs = (name: string) => async (...a: unknown[]) => void m.calls.push([name, ...a]);
vi.mock('../net/account', () => {
  const account = () => ({ permanent: m.permanent });
  return { useAccount: account, refreshAccount: async () => account() };
});
vi.mock('../premium/catalog', async (real) => ({ ...(await real<object>()), useFeature: () => ({ unlocked: true, gate: (f: unknown) => f }) }));
vi.mock('../net/social', async (real) => ({
  ...(await real<object>()),
  joinedHandle: () => m.joined,
  socialMe: async () => (m.calls.push(['socialMe']), m.joined ? { handle: m.joined, name: '', color: '', username: 'ann_w', showActivity: true, showStats: true, showOnline: true } : null),
  listFriends: async () => m.friends,
  publishStats: async () => undefined,
  profileStats: async () => null,
  friendsBoard: async () => [
    { handle: 'BBBBBBBB', name: 'Ben', color: '#ffffff', mine: false, played: { a: 3 } },
    { handle: 'ABCDEFGH', name: 'Ann', color: '#ffffff', mine: true, played: { a: 5 } },
  ],
  answerFriend: logs('answer'),
  removeFriend: logs('remove'),
  unblockFriend: logs('unblock'),
  setOnline: async (on: boolean) => {
    if (m.down) throw new Error('down');
    m.calls.push(['online', on]);
  },
}));
const { default: Social } = await import('./Social');

const person = (handle: string, name: string, state: string) => ({ handle, name, color: '#ffffff', state, username: null, online: null });
beforeEach(() => {
  phone.clear();
  Object.assign(m, { permanent: true, joined: 'ABCDEFGH', friends: [], calls: [], down: false });
});
const open = async () => {
  vi.useFakeTimers();
  const ui = await show(<Social />);
  await ui.wait(50);
  return ui;
};

it('without friends: your code, the add field and Privacy', async () => {
  const ui = await open();
  expect(ui.text()).toContain('ABCD-EFGH');
  expect(ui.text()).toContain('No friends yet');
  expect(ui.text()).toContain('Privacy');
  for (const gone of ['Leaderboard', 'Stories', 'Groups', 'Activity', 'Friend requests', 'Blocked']) expect(ui.text()).not.toContain(gone);
  await ui.close();
});

it('friends and the ones asked stand in one list, requests above it', async () => {
  m.friends = [person('BBBBBBBB', 'Ben', 'friend'), person('CCCCCCCC', 'Cleo', 'outgoing'), person('DDDDDDDD', 'Dan', 'incoming')];
  const ui = await open();
  expect(ui.text()).toMatch(/Friend requests.*Dan.*Your friends.*Ben.*Cleo.*Asked/s);
  ui.tap('Accept');
  await ui.wait(50);
  ui.tap('Cancel');
  await ui.wait(50);
  expect(m.calls).toContainEqual(['answer', 'DDDDDDDD', true]);
  expect(m.calls).toContainEqual(['remove', 'CCCCCCCC']);
  ui.tap(/^Leaderboard/);
  await ui.wait(50);
  expect(ui.text()).toContain('5 games');
  await ui.close();
});

it('Privacy holds the switches and the people blocked', async () => {
  m.friends = [person('EEEEEEEE', 'Eve', 'blocked')];
  const ui = await open();
  expect(ui.text()).not.toContain('Eve');
  ui.tap(/^Privacy/);
  await ui.wait(50);
  ui.tap(/^Show when I’m active/);
  await ui.wait(50);
  ui.tap('Unblock');
  await ui.wait(50);
  expect(m.calls).toContainEqual(['online', false]);
  expect(m.calls).toContainEqual(['unblock', 'EEEEEEEE']);
  await ui.close();
});

it('a switch that fails says so in the window itself, not on the page behind it', async () => {
  m.down = true;
  const ui = await open();
  ui.tap(/^Privacy/);
  await ui.wait(50);
  ui.tap(/^Show when I’m active/);
  await ui.wait(50);
  // The window (its title, then the message) comes after the page and its Privacy row.
  expect(ui.text()).toMatch(/PrivacyPrivacyThat didn’t work.*Share my stats/s);
  await ui.close();
});

it('a guest without a code is only asked to make an account, and the server is left alone', async () => {
  Object.assign(m, { permanent: false, joined: null });
  const ui = await open();
  expect(ui.text()).toContain('Make an account');
  expect(ui.text()).not.toContain('Get my friend code');
  expect(m.calls).toEqual([]);
  await ui.close();
});
