import { act } from 'react';
import { fire, phone, show, type FakeNode } from '../testDom';
import { beforeEach, expect, it, vi } from 'vitest';

/* The Friends page: your code, adding someone, requests, the friends, and two rows. Nothing else. */
const m = vi.hoisted(() => ({ permanent: true, joined: 'ABCDEFGH' as string | null, friends: [] as object[], calls: [] as unknown[][], down: false, store: false }));
const logs = (name: string) => async (...a: unknown[]) => void m.calls.push([name, ...a]);
vi.mock('../net/account', async (real) => {
  const account = () => ({ permanent: m.permanent, username: m.permanent ? 'ann_w' : null });
  return {
    ...(await real<object>()),
    useAccount: account,
    refreshAccount: async () => account(),
    providersOffered: () => ({ apple: m.store, google: m.store }),
    providerSignIn: async (p: string) => (m.calls.push(['provider', p]), (m.permanent = true), 'linked'),
    sendCode: async (email: string) => ({ email, flow: 'upgrade' }),
    verifyCode: async () => ((m.permanent = true), 'upgraded'),
    setUsername: logs('username'),
  };
});
vi.mock('../premium/catalog', async (real) => ({ ...(await real<object>()), useFeature: () => ({ unlocked: true, gate: (f: unknown) => f }) }));
vi.mock('../net/social', async (real) => ({
  ...(await real<object>()),
  joinedHandle: () => m.joined,
  fetchFriends: async () => (m.calls.push(['fetchFriends']), { me: m.joined ? { handle: m.joined, name: '', color: '', username: 'ann_w', showStats: true, showOnline: true } : null, friends: m.friends }),
  joinSocial: async (...a: unknown[]) => (m.calls.push(['join', ...a]), (m.joined = 'ABCDEFGH')),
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
  Object.assign(m, { permanent: true, joined: 'ABCDEFGH', friends: [], calls: [], down: false, store: false });
});
const open = async () => {
  vi.useFakeTimers();
  const ui = await show(<Social />);
  await ui.wait(50);
  return ui;
};

const all = (tag: string) => (document.body as unknown as FakeNode).querySelectorAll(tag);
const type = async (label: string, text: string) => {
  const input = all('input').find((i) => i.getAttribute('aria-label') === label)!;
  const props = Object.entries(input).find(([k]) => k.startsWith('__reactProps'))![1] as { onChange: (e: unknown) => void };
  await act(async () => props.onChange({ target: { value: text } }));
};
const send = () => fire(all('form').at(-1)!, 'submit');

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

it('a guest without a code is asked to make an account in the first frame, and the server is left alone', async () => {
  Object.assign(m, { permanent: false, joined: null });
  vi.useFakeTimers();
  const ui = await show(<Social />);
  expect(ui.text()).toContain('Make an account');
  await ui.wait(50);
  expect(ui.text()).toContain('Make an account');
  expect(ui.text()).not.toContain('Get my friend code');
  // The browser has no Apple or Google sign-in: e-mail only, and no "or" beside nothing.
  expect(ui.text()).toContain('Continue with E-mail');
  expect(ui.text()).not.toMatch(/Apple|Google/);
  expect(m.calls).toEqual([]);
  await ui.close();
});

it('makes the account right there with Apple or Google, then asks for a username, then gives the friend code', async () => {
  Object.assign(m, { permanent: false, joined: null, store: true });
  const ui = await open();
  expect(ui.text()).toMatch(/Continue with Apple.*Continue with Google.*or.*Continue with E-mail/s);
  ui.tap('Continue with Google');
  await ui.wait(50);
  expect(m.calls).toContainEqual(['provider', 'google']);
  expect(ui.text()).toContain('Friends find you by it.');
  ui.tap('Skip');
  await ui.wait(50);
  // No name in My Profile yet: the account's username is one.
  ui.tap('Get my friend code');
  await ui.wait(50);
  expect(m.calls).toContainEqual(['join', 'ann_w', expect.any(String)]);
  expect(ui.text()).toContain('ABCD-EFGH');
  await ui.close();
});

it('with an e-mail the code and the password are asked for on the same page', async () => {
  Object.assign(m, { permanent: false, joined: null });
  const ui = await open();
  await type('E-mail', 'ann@example.com');
  send();
  await ui.wait(50);
  expect(ui.text()).toContain('Type the code we sent to ann@example.com.');
  await type('Code from the e-mail', '123456');
  send();
  await ui.wait(50);
  // Signed in already, but not done: the page stays with it.
  expect(ui.text()).toContain('Choose a password');
  ui.tap('Later: sign in with codes for now');
  await ui.wait(50);
  expect(ui.text()).toContain('Friends find you by it.');
  await ui.close();
});
