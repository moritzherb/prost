import '../testDom';
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fire, show, type FakeNode } from '../testDom';

/* Settings, Account: quick fingers and leaving while the server is still answering. */
const m = vi.hoisted(() => ({
  log: [] as string[],
  account: { permanent: false, providers: [] as string[] },
  answer: (() => {}) as (r: string) => void,
  /** As in net/account.ts: a restart is waiting only after a recovery code was right. */
  recovered: false,
}));
const ask = (name: string) => () => (m.log.push(name), new Promise((done) => (m.answer = done as (r: string) => void)));
vi.mock('../net/account', async (original) => ({
  ...(await original<typeof import('../net/account')>()),
  useAccount: () => ({ signedIn: true, email: null, pendingEmail: null, username: null, changeableAt: null, ...m.account }),
  providersOffered: () => ({ apple: false, google: true }),
  refreshAccount: async () => {},
  resumeMerge: async () => {},
  providerSignIn: ask('google'),
  sendCode: ask('code sent'),
  sendRecovery: ask('recovery sent'),
  verifyCode: ask('code checked'),
  finishRecovery: async () => {
    if (m.recovered) m.log.push('starts again as the account');
    m.recovered = false;
  },
}));
const { default: AccountSection } = await import('./AccountSection');

const type = async (label: string, text: string) => {
  const input = (document.body as unknown as FakeNode).querySelectorAll('input').find((i) => i.getAttribute('aria-label') === label)!;
  const props = Object.entries(input).find(([k]) => k.startsWith('__reactProps'))![1] as { onChange: (e: unknown) => void };
  await act(async () => props.onChange({ target: { value: text } }));
};
const send = () => fire((document.body as unknown as FakeNode).querySelectorAll('form').at(-1)!, 'submit');
const answered = (r: string) =>
  act(async () => {
    m.recovered = r === 'recovered';
    m.answer(r);
  });

/** At the code from the e-mail for a forgotten password, sent and not answered yet. */
async function checkingRecovery() {
  const ui = await show(<AccountSection />);
  ui.tap(/^Create an account or sign in/);
  await ui.wait(300);
  ui.tap('Sign in with password');
  ui.tap('Forgot password?');
  await type('E-mail', 'a@example.com');
  send();
  await act(async () => m.answer({ email: 'a@example.com', flow: 'recovery' } as never));
  await type('Code from the e-mail', '123456');
  send();
  return ui;
}

beforeEach(() => {
  vi.useFakeTimers();
  m.log = [];
  m.account = { permanent: false, providers: [] };
});

describe('the account in Settings', () => {
  it('sends one code for two quick taps', async () => {
    const ui = await show(<AccountSection />);
    ui.tap(/^Create an account or sign in/);
    await ui.wait(300);
    await type('E-mail', 'a@example.com');
    send();
    send();
    expect(m.log).toEqual(['code sent']);
    await ui.close();
  });

  it('asks Google once for two quick taps on Connect: a second question would take the answer of the first', async () => {
    m.account = { permanent: true, providers: ['email'] };
    const ui = await show(<AccountSection />);
    ui.tap(/^Connect Google/);
    ui.tap(/^Connect Google/);
    expect(m.log).toEqual(['google']);
    await ui.close();
  });

  it('after a recovery code the new password is asked for, and closing starts the app as the account', async () => {
    const ui = await checkingRecovery();
    await answered('recovered');
    expect(ui.text()).toContain('Set a new password');
    expect(m.log).toEqual(['recovery sent', 'code checked']);
    ui.tap('Cancel');
    expect(m.log.slice(2)).toEqual(['starts again as the account']);
    await ui.close();
  });

  it('a recovery code answered after the sheet was closed, or the page left, starts the app as the account too', async () => {
    const closed = await checkingRecovery();
    closed.tap('Cancel');
    await closed.wait(300);
    await answered('recovered');
    expect(m.log).toEqual(['recovery sent', 'code checked', 'starts again as the account']);
    await closed.close();

    m.log = [];
    const left = await checkingRecovery();
    await left.close();
    await answered('recovered');
    expect(m.log).toEqual(['recovery sent', 'code checked', 'starts again as the account']);
  });
});
