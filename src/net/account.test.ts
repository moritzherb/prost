import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// localStorage, in memory (the tests run in Node).
vi.hoisted(() => {
  const map = new Map<string, string>();
  (globalThis as { localStorage?: Storage }).localStorage = {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  };
});

/** A fake Supabase client: the current user, what each auth call answers, and the order of everything asked. */
const fake = vi.hoisted(() => {
  const s = {
    user: { id: 'guest', is_anonymous: true, email: '' as string, new_email: '' as string } as Record<string, unknown> | null,
    log: [] as string[],
    errors: {} as Record<string, { code?: string; message?: string; status?: number } | null>,
    rpcData: {} as Record<string, unknown>,
    next: { id: 'acct', is_anonymous: false, email: 'a@example.com' } as Record<string, unknown>,
    fnError: null as unknown,
    fnData: null as unknown,
    listener: null as null | ((m: unknown) => void),
    reply: null as null | Record<string, unknown>,
    asked: [] as Record<string, unknown>[],
    /** The CAPTCHA: off, its tokens, or a challenge that fails. */
    captcha: 'off' as 'off' | 'on' | 'fails' | 'closed',
    /** The connection is gone when the next guest would be made. */
    noGuest: false,
  };
  /** ' t' after a call that carried a token. */
  const t = (o?: { captchaToken?: string }) => (o?.captchaToken ? ` ${o.captchaToken}` : '');
  const answer = (name: string) => ({ data: {}, error: s.errors[name] ?? null });
  const client = {
    auth: {
      // Not reached: Supabase answers no user and an error (the sign-in on the phone stays).
      getUser: async () => (s.errors.getUser ? { data: { user: null }, error: s.errors.getUser } : { data: { user: s.user }, error: null }),
      updateUser: async (a: object) => (s.log.push(`updateUser ${JSON.stringify(a)}`), answer('updateUser')),
      signInWithOtp: async (a: { email: string; options: { captchaToken?: string } }) => (s.log.push(`signInWithOtp ${a.email}${t(a.options)}`), answer('signInWithOtp')),
      resetPasswordForEmail: async (e: string, o: { captchaToken?: string }) => (s.log.push(`reset ${e}${t(o)}`), answer('reset')),
      verifyOtp: async (a: { type: string }) => {
        s.log.push(`verifyOtp ${a.type}`);
        const r = answer('verifyOtp');
        if (!r.error) s.user = a.type === 'email_change' ? { ...s.user, is_anonymous: false } : s.next;
        return r;
      },
      signInWithPassword: async (a: { options: { captchaToken?: string } }) => {
        s.log.push(`signInWithPassword${t(a.options)}`);
        const r = answer('signInWithPassword');
        if (!r.error) s.user = s.next;
        return r;
      },
      signOut: async (a: object) => (s.log.push(`signOut ${JSON.stringify(a)}`), (s.user = null), { error: null }),
      signInAnonymously: async () => ((s.user = { id: 'fresh', is_anonymous: true }), { error: null }),
      linkIdentity: async (a: { provider: string; nonce?: string }) => {
        s.log.push(`linkIdentity ${a.provider}${a.nonce ? ' nonce' : ''}`);
        const r = answer('linkIdentity');
        if (!r.error) s.user = { ...s.user, is_anonymous: false };
        return r;
      },
      signInWithIdToken: async (a: { provider: string }) => {
        s.log.push(`signInWithIdToken ${a.provider}`);
        const r = answer('signInWithIdToken');
        if (!r.error) s.user = s.next;
        return r;
      },
    },
    rpc: async (fn: string, args?: object) => (s.log.push(`rpc ${fn}${args ? ' ' + JSON.stringify(args) : ''}`), { data: s.rpcData[fn] ?? null, error: s.errors[fn] ?? null }),
    functions: { invoke: async (fn: string, o: { body: unknown }) => (s.log.push(`fn ${fn} ${JSON.stringify(o.body)}`), { data: s.fnData, error: s.fnError }) },
  };
  return { s, client };
});

vi.mock('./cloud', () => ({
  cloudOn: true,
  signedIn: async (check?: () => Promise<{ captchaToken?: string }>) => {
    if (!fake.s.user) {
      const { captchaToken } = (await check?.()) ?? {};
      if (fake.s.noGuest) throw new Error('offline');
      if (captchaToken) fake.s.log.push(`guest ${captchaToken}`);
      fake.s.user = { id: 'fresh', is_anonymous: true };
    }
    return fake.client;
  },
  alreadySignedIn: async () => (fake.s.user ? fake.client : null),
  keptUser: () => fake.s.user,
  restart: () => fake.s.log.push('restart'),
}));
vi.mock('./captcha', async (original) => ({
  captchaDown: (await original<typeof import('./captcha')>()).captchaDown,
  captcha: async (asked: boolean) => {
    if (fake.s.captcha === 'fails') throw new Error('failed');
    if (fake.s.captcha === 'closed') throw new Error('unanswered');
    if (fake.s.captcha === 'off') return {};
    fake.s.log.push(asked ? 'challenge' : 'challenge unasked');
    return { captchaToken: 'token' };
  },
}));
vi.mock('../lib/native', () => ({
  toNative: (m: Record<string, unknown>) => {
    if (m.type !== 'sign-in') return fake.s.log.push(`native ${JSON.stringify(m)}`);
    fake.s.asked.push(m);
    if (fake.s.reply) queueMicrotask(() => fake.s.listener?.({ type: 'sign-in', provider: m.provider, ...fake.s.reply }));
  },
  onNative: (fn: (m: unknown) => void) => ((fake.s.listener = fn), () => {}),
}));
vi.mock('./social', () => ({ forgetJoined: () => fake.s.log.push('forgetJoined') }));
vi.mock('../progress/season', () => ({ forgetProgress: () => fake.s.log.push('forgetProgress') }));
const flush = vi.hoisted(() => ({ fn: vi.fn(async () => undefined) }));
vi.mock('../progress/sessions', () => ({ flushFinishes: flush.fn }));
const lastSync = vi.hoisted(() => ({ fn: vi.fn(async () => undefined) }));
vi.mock('./backupSync', () => ({ setSyncOn: (on: boolean) => fake.s.log.push(`sync ${on}`), syncBeforeLeaving: lastSync.fn }));
const owned = vi.hoisted(() => ({ set: new Set<string>() }));
vi.mock('../premium/store', () => ({ getEntitlements: () => owned.set }));

import { AccountError, accountFail, deleteAccount, finishRecovery, providerSignIn, providersOffered, refreshAccount, resumeMerge, sendCode, sendRecovery, setPassword, setUsername, signInWithPassword, signOut, useAccount, verifyCode, watchMerge } from './account';

const kind = (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof AccountError ? e.kind : String(e)));
const s = fake.s;

beforeEach(() => {
  s.user = { id: 'guest', is_anonymous: true, email: '', new_email: '' };
  s.next = { id: 'acct', is_anonymous: false, email: 'a@example.com' };
  s.log = [];
  s.errors = {};
  s.rpcData = { account_merge_ticket: 'secret', account_me: { username: 'ben', changeable_at: null } };
  s.fnError = null;
  owned.set = new Set();
  s.reply = { result: 'ok', token: 'id-token' };
  s.asked = [];
  s.captcha = 'off';
  s.noGuest = false;
  localStorage.clear();
});

describe('a guest adds an e-mail', () => {
  it('becomes the account in place: same user, no merge, no restart', async () => {
    const p = await sendCode('  Ben@Example.COM ');
    expect(p).toEqual({ email: 'ben@example.com', flow: 'upgrade' });
    expect(await verifyCode(p, '123 456')).toBe('upgraded');
    expect(s.user?.id).toBe('guest');
    expect(s.log).toEqual(['updateUser {"email":"ben@example.com"}', 'verifyOtp email_change', 'rpc account_me']);
  });

  it('an e-mail that has an account gets a sign-in code; the guest\'s data moves when it comes back', async () => {
    s.errors.updateUser = { code: 'email_exists' };
    const p = await sendCode('a@example.com');
    expect(p.flow).toBe('sign-in');
    owned.set = new Set(['premium']);
    expect(await verifyCode(p, '123456')).toBe('switched');
    // The ticket is made as the guest, before the sign-in; redeemed as the account after it.
    expect(s.log).toEqual([
      'updateUser {"email":"a@example.com"}',
      'signInWithOtp a@example.com',
      'rpc account_merge_ticket',
      'verifyOtp email',
      'rpc account_merge {"p_ticket":"secret"}',
      'forgetJoined',
      'forgetProgress',
      'sync false',
      'native {"type":"identity","userId":"acct"}',
      'native {"type":"restore"}',
      'restart',
    ]);
    expect(localStorage.getItem('prost:merge-pending')).toBeNull();
  });

  it('no ticket, no sign-in: a guest is never left behind with its data', async () => {
    s.errors.account_merge_ticket = { message: 'Failed to fetch' };
    expect(await kind(verifyCode({ email: 'a@example.com', flow: 'sign-in' }, '123456'))).toBe('offline');
    expect(s.log).toEqual(['rpc account_merge_ticket']);
    expect(s.user?.id).toBe('guest');
  });

  it('a merge that fails after the sign-in is kept and tried again on the next start', async () => {
    s.errors.account_merge = { message: 'Failed to fetch' };
    await verifyCode({ email: 'a@example.com', flow: 'sign-in' }, '123456');
    expect(JSON.parse(localStorage.getItem('prost:merge-pending')!).ticket).toBe('secret');
    s.errors.account_merge = null;
    s.log = [];
    await resumeMerge();
    expect(s.log).toEqual(['rpc account_merge {"p_ticket":"secret"}']);
    expect(localStorage.getItem('prost:merge-pending')).toBeNull();
  });

  it('a wrong code or a bad e-mail is said as such', async () => {
    expect(await kind(sendCode('not-an-email'))).toBe('bad-email');
    s.errors.verifyOtp = { code: 'otp_expired' };
    expect(await kind(verifyCode({ email: 'a@example.com', flow: 'upgrade' }, '111111'))).toBe('bad-code');
    expect(await kind(verifyCode({ email: 'a@example.com', flow: 'upgrade' }, '12'))).toBe('bad-code');
    s.errors.updateUser = { code: 'over_email_send_rate_limit' };
    expect(await kind(sendCode('a@example.com'))).toBe('too-many');
  });

  it('password sign-in and recovery merge too; recovery starts again only after the new password', async () => {
    await signInWithPassword('a@example.com', 'hunter22');
    expect(s.log.slice(0, 3)).toEqual(['rpc account_merge_ticket', 'signInWithPassword', 'rpc account_merge {"p_ticket":"secret"}']);
    expect(s.log).not.toContain('native {"type":"restore"}');

    s.user = { id: 'guest', is_anonymous: true };
    s.log = [];
    const p = await sendRecovery('a@example.com');
    expect(await verifyCode(p, '654321')).toBe('recovered');
    expect(s.log).toEqual(['reset a@example.com', 'rpc account_merge_ticket', 'verifyOtp recovery', 'rpc account_merge {"p_ticket":"secret"}']);
    expect(await kind(finishRecovery('short'))).toBe('weak-password');
    expect(s.log).not.toContain('restart');
    await finishRecovery('a new password');
    expect(s.log.slice(-2)).toEqual(['native {"type":"identity","userId":"acct"}', 'restart']);
    expect(s.log).toContain('updateUser {"password":"a new password"}');
  });

  it('a wrong password', async () => {
    s.errors.signInWithPassword = { code: 'invalid_credentials' };
    expect(await kind(signInWithPassword('a@example.com', 'nope1234'))).toBe('wrong-password');
    // The guest stays itself; the unused ticket simply expires.
    expect(s.user?.id).toBe('guest');
  });
});

describe('an account', () => {
  beforeEach(() => {
    s.user = { id: 'acct', is_anonymous: false, email: 'a@example.com' };
  });

  it('reads its state', async () => {
    s.rpcData.account_me = { username: 'Ben', changeable_at: new Date(Date.now() + 86_400_000).toISOString() };
    const a = await refreshAccount();
    expect(a).toMatchObject({ signedIn: true, permanent: true, email: 'a@example.com', username: 'Ben' });
    expect(a.changeableAt).not.toBeNull();
  });

  it('sets a password of at least 8 characters, and a username', async () => {
    expect(await kind(setPassword('short'))).toBe('weak-password');
    await setPassword('long enough');
    s.errors.account_set_username = { code: '55000' };
    expect(await kind(setUsername('Benjamin'))).toBe('too-soon');
    expect(await kind(setUsername('no spaces'))).toBe('bad-name');
    s.errors.account_set_username = { code: '23505' };
    expect(await kind(setUsername('taken_one'))).toBe('taken');
  });

  it('signs out on this phone only and goes on as a new guest; data stays unless asked', async () => {
    localStorage.setItem('prost:players', '[1]');
    flush.fn.mockImplementationOnce(async () => void s.log.push('reports sent'));
    await signOut(false);
    // A finished game still to report goes out as the user who played it.
    expect(s.log.shift()).toBe('reports sent');
    expect(s.log).toEqual(['signOut {"scope":"local"}', 'forgetJoined', 'forgetProgress', 'sync false', 'native {"type":"identity","userId":"fresh"}', 'restart']);
    expect(localStorage.getItem('prost:players')).toBe('[1]');

    s.user = { id: 'acct', is_anonymous: false };
    await signOut(true);
    expect(localStorage.getItem('prost:players')).toBeNull();
  });

  it('deletes only with the right confirmation', async () => {
    s.fnError = { message: 'x', context: { status: 403 } };
    expect(await kind(deleteAccount('wrong'))).toBe('mismatch');
    expect(s.user?.id).toBe('acct');
    s.fnError = null;
    s.log = [];
    await deleteAccount(' ben ');
    expect(s.log[0]).toBe('fn delete-account {"confirm":"ben"}');
    expect(s.log).toContain('native {"type":"identity","userId":"fresh"}');
  });

  it('after a deletion that failed half way the sheet asks for what the server takes next', async () => {
    /** What the delete sheet asks for (AccountSection). */
    const asks = () => renderToStaticMarkup(createElement(() => { const a = useAccount(); return a.username ?? a.email; }));
    await refreshAccount();
    expect(asks()).toBe('ben');
    // Offline: nothing is known to be gone, so the username stays.
    s.fnError = { message: 'Failed to fetch' };
    s.errors.account_me = { message: 'Failed to fetch' };
    s.rpcData = {};
    expect(await kind(deleteAccount('ben'))).not.toBe('ok');
    expect(asks()).toBe('ben');
    // The data is gone, the user is not: the e-mail.
    s.fnError = { message: 'x', context: { status: 500 } };
    s.errors = {};
    s.rpcData = { account_me: { username: null, changeable_at: null } };
    expect(await kind(deleteAccount('ben'))).not.toBe('ok');
    expect(asks()).toBe('a@example.com');
  });

  describe('with Sign in with Apple', () => {
    const appleUser = () => {
      s.user = { id: 'acct', is_anonymous: false, identities: [{ provider: 'email' }, { provider: 'apple' }] };
    };
    const offer = (apple: boolean) => s.listener?.({ type: 'sign-in-options', apple, google: false });
    beforeEach(() => {
      appleUser();
      offer(true);
      s.fnData = { apple: 'revoked' };
      s.reply = { result: 'ok', token: 'id-token', code: 'one-time' };
    });

    it('asks Apple again and hands its one-time code to the server; the app starts again', async () => {
      expect(await deleteAccount('ben')).toBeNull();
      expect(s.asked).toHaveLength(1);
      expect(s.log[0]).toBe('fn delete-account {"confirm":"ben","apple":"one-time"}');
      expect(s.log.at(-1)).toBe('restart');
    });

    it('Apple’s sheet closed: nothing is deleted; the next try goes on without Apple and says what is left', async () => {
      s.reply = { result: 'cancelled' };
      expect(await kind(deleteAccount('ben'))).toBe('cancelled');
      expect(s.log).toEqual([]);
      s.fnData = { apple: 'manual' };
      const last = await deleteAccount('ben', true);
      expect(s.asked).toHaveLength(1);
      expect(s.log[0]).toBe('fn delete-account {"confirm":"ben"}');
      expect(s.log).toContain('forgetProgress');
      expect(s.log).not.toContain('restart');
      last?.();
      expect(s.log.at(-1)).toBe('restart');
    });

    it('an Apple failure, another phone or an older server never stop the deletion', async () => {
      s.reply = { result: 'error' };
      s.fnData = { apple: 'manual' };
      expect(await deleteAccount('ben')).toBeTypeOf('function');
      expect(s.log[0]).toBe('fn delete-account {"confirm":"ben"}');
      appleUser();
      offer(false);
      s.asked = [];
      s.fnData = null;
      expect(await deleteAccount('ben')).toBeTypeOf('function');
      expect(s.asked).toEqual([]);
    });

    it('an account without Apple is never asked', async () => {
      s.user = { id: 'acct', is_anonymous: false, identities: [{ provider: 'google' }] };
      s.fnData = null;
      expect(await deleteAccount('ben')).toBeNull();
      expect(s.asked).toEqual([]);
    });
  });
});

describe('Apple and Google', () => {
  it('hears which providers the store app offers', () => {
    s.listener?.({ type: 'sign-in-options', apple: true, google: false });
    expect(providersOffered()).toEqual({ apple: true, google: false });
  });

  it('a guest links the identity: same user, no merge; Apple gets a hashed nonce, Supabase the raw one', async () => {
    expect(await providerSignIn('apple')).toBe('linked');
    expect(s.user?.id).toBe('guest');
    expect(s.asked[0].nonce).toMatch(/^[0-9a-f]{64}$/);
    expect(s.log).toEqual(['linkIdentity apple nonce', 'rpc account_me']);
    s.log = [];
    s.asked = [];
    await providerSignIn('google');
    expect(s.asked[0]).toEqual({ type: 'sign-in', provider: 'google' });
    expect(s.log[0]).toBe('linkIdentity google');
  });

  it('an identity that has an account already: the guest signs in to it and its data moves over', async () => {
    s.errors.linkIdentity = { code: 'identity_already_exists' };
    expect(await providerSignIn('google')).toBe('switched');
    expect(s.log.slice(0, 4)).toEqual(['linkIdentity google', 'rpc account_merge_ticket', 'signInWithIdToken google', 'rpc account_merge {"p_ticket":"secret"}']);
    expect(s.log.at(-1)).toBe('restart');
  });

  it('an account cannot take an identity another account has; cancelling says nothing', async () => {
    s.user = { id: 'acct', is_anonymous: false, email: 'a@example.com' };
    s.errors.linkIdentity = { code: 'identity_already_exists' };
    expect(await kind(providerSignIn('apple'))).toBe('identity-taken');
    s.reply = { result: 'cancelled' };
    expect(await kind(providerSignIn('apple'))).toBe('cancelled');
    s.reply = { result: 'unavailable' };
    expect(await kind(providerSignIn('apple'))).toBe('failed');
    expect(s.user?.id).toBe('acct');
  });
});

describe('errors', () => {
  it('maps auth and database codes', () => {
    const k = (e: object) => {
      try {
        accountFail(e);
      } catch (x) {
        return (x as AccountError).kind;
      }
    };
    expect(k({ code: 'weak_password' })).toBe('weak-password');
    expect(k({ code: 'reauthentication_needed' })).toBe('reauth');
    expect(k({ code: 'otp_disabled' })).toBe('no-account');
    expect(k({ code: '22023' })).toBe('bad-name');
    expect(k({ status: 429 })).toBe('too-many');
    expect(k({ message: 'NetworkError when attempting to fetch resource.' })).toBe('offline');
    expect(k({})).toBe('failed');
  });
});

describe('with a CAPTCHA switched on', () => {
  const has = () => (s.user = { id: 'acct', is_anonymous: false });

  it('every call Supabase checks carries a token of its own, asked for as the player’s own step', async () => {
    s.captcha = 'on';
    s.errors.updateUser = { code: 'email_exists' };
    await sendCode('a@example.com');
    await sendRecovery('a@example.com');
    await signInWithPassword('a@example.com', 'hunter22');
    expect(s.log.filter((l) => /challenge|token/.test(l))).toEqual(['challenge', 'signInWithOtp a@example.com token', 'challenge', 'reset a@example.com token', 'challenge', 'signInWithPassword token']);
  });

  it('signing out and deleting get the next guest’s token before anything is gone', async () => {
    s.captcha = 'on';
    has();
    await signOut(false);
    expect(s.log.slice(0, 3)).toEqual(['challenge', 'signOut {"scope":"local"}', 'guest token']);
    s.log = [];
    has();
    await deleteAccount('ben');
    expect(s.log.slice(0, 2)).toEqual(['challenge', 'fn delete-account {"confirm":"ben"}']);
    expect(s.log).toContain('guest token');
  });

  it('a challenge that fails changes nothing and says so', async () => {
    s.captcha = 'fails';
    has();
    for (const step of [() => sendCode('a@example.com'), () => sendRecovery('a@example.com'), () => signInWithPassword('a@example.com', 'hunter22'), () => signOut(true), () => deleteAccount('ben')]) {
      s.captcha = 'fails';
      expect(await kind(step())).toBe('captcha-down');
      s.captcha = 'closed';
      expect(await kind(step())).toBe('captcha');
    }
    expect(s.log).toEqual([]);
    expect(s.user?.id).toBe('acct');
  });

  it('so does a token Supabase refuses', async () => {
    s.captcha = 'on';
    s.errors.signInWithPassword = { code: 'captcha_failed', status: 400 };
    expect(await kind(signInWithPassword('a@example.com', 'hunter22'))).toBe('captcha-down');
    expect(s.user?.id).toBe('guest');
  });
});

/* The connection drops, or the server doesn't answer, at one single step. */
describe('when one step does not get through', () => {
  const down = { message: 'Failed to fetch', status: 0 };
  /** What the delete sheet asks for (AccountSection). */
  const asks = () => renderToStaticMarkup(createElement(() => { const a = useAccount(); return a.username ?? a.email; }));

  it('not knowing who the phone is stops the sign-in: a guest is never left behind with its data', async () => {
    s.errors.getUser = { message: 'upstream', status: 503 };
    expect(await kind(verifyCode({ email: 'a@example.com', flow: 'sign-in' }, '123456'))).toBe('failed');
    expect(await kind(signInWithPassword('a@example.com', 'hunter22'))).toBe('failed');
    expect(s.log.filter((l) => /verifyOtp|signInWithPassword/.test(l))).toEqual([]);
    expect(s.user?.id).toBe('guest');
  });

  it('a new e-mail is not told that it has no account, a guest not that its Google account is taken', async () => {
    s.errors.getUser = down;
    s.errors.signInWithOtp = { code: 'otp_disabled' };
    expect(await kind(sendCode('new@example.com'))).toBe('offline');
    s.errors.linkIdentity = { code: 'identity_already_exists' };
    expect(await kind(providerSignIn('google'))).toBe('offline');
  });

  it('an account without a connection is still shown as that account', async () => {
    s.user = { id: 'acct', is_anonymous: false, email: 'a@example.com' };
    await refreshAccount();
    s.errors.getUser = down;
    s.errors.account_me = down;
    expect(await refreshAccount()).toMatchObject({ signedIn: true, permanent: true, email: 'a@example.com', username: 'ben' });
    // Gone on the server: a guest.
    s.errors.getUser = { code: 'user_not_found', status: 403 };
    expect(await refreshAccount()).toMatchObject({ signedIn: false, permanent: false });
  });

  it('the app opens knowing the account, before any server has answered: no "Create account" for someone who has one', async () => {
    const opened = async () => {
      vi.resetModules();
      const { useAccount } = await import('./account');
      const { renderToStaticMarkup: draw } = await import('react-dom/server');
      const { createElement: make } = await import('react');
      return draw(make(() => `${useAccount().permanent}`));
    };
    s.user = { id: 'acct', is_anonymous: false, email: 'a@example.com' };
    expect(await opened()).toBe('true');
    s.user = { id: 'guest', is_anonymous: true };
    expect(await opened()).toBe('false');
    s.user = null;
    expect(await opened()).toBe('false');
  });

  it('signing out and deleting finish on the phone even if the next guest can’t be made yet', async () => {
    s.user = { id: 'acct', is_anonymous: false };
    s.noGuest = true;
    localStorage.setItem('prost:players', '[1]');
    expect(await kind(signOut(true))).toBe('ok');
    expect(localStorage.getItem('prost:players')).toBeNull();
    expect(s.log).toEqual(['signOut {"scope":"local"}', 'forgetJoined', 'forgetProgress', 'sync false', 'restart']);

    s.user = { id: 'acct', is_anonymous: false };
    expect(await kind(deleteAccount('ben'))).toBe('ok');
    expect(s.log.at(-1)).toBe('restart');
  });

  it('a merge left over is finished by the next start or once there is a connection, not only in Settings', async () => {
    localStorage.setItem('prost:merge-pending', JSON.stringify({ ticket: 'secret', until: Date.now() + 60_000 }));
    s.user = { id: 'acct', is_anonymous: false };
    const on = new Map<string, () => void>();
    vi.stubGlobal('window', { addEventListener: (type: string, fn: () => void) => on.set(type, fn), removeEventListener: () => {} });
    s.errors.account_merge = down;
    watchMerge();
    await vi.waitFor(() => expect(s.log).toEqual(['rpc account_merge {"p_ticket":"secret"}']));
    s.errors.account_merge = null;
    on.get('online')?.();
    await vi.waitFor(() => expect(localStorage.getItem('prost:merge-pending')).toBeNull());
    vi.unstubAllGlobals();
    expect(readFileSync('src/App.tsx', 'utf8')).toMatch(/useEffect\(watchMerge, \[\]\)/);
  });

  it('what is not synced yet goes up before the sign-in and the phone’s data go', async () => {
    s.user = { id: 'acct', is_anonymous: false };
    localStorage.setItem('prost:players', '[1]');
    lastSync.fn.mockImplementationOnce(async () => void s.log.push(`synced ${localStorage.getItem('prost:players')}`));
    await signOut(true);
    expect(s.log.slice(0, 2)).toEqual(['synced [1]', 'signOut {"scope":"local"}']);
  });

  it('after a refused confirmation the sheet asks for what the server takes now', async () => {
    s.user = { id: 'acct', is_anonymous: false, email: 'a@example.com' };
    await refreshAccount();
    expect(asks()).toBe('ben');
    // "Delete my data", or the account's other phone, took the username.
    s.rpcData.account_me = { username: null, changeable_at: null };
    s.fnError = { message: 'x', context: { status: 403 } };
    expect(await kind(deleteAccount('ben'))).toBe('mismatch');
    expect(asks()).toBe('a@example.com');
  });

  it('looks bought with Dice Coins or earned in a season are no store purchase to restore', async () => {
    owned.set = new Set(['shop_item:frame-gold', 'season_item:s1:gold']);
    await signInWithPassword('a@example.com', 'hunter22');
    expect(s.log).not.toContain('native {"type":"restore"}');
    s.user = { id: 'guest', is_anonymous: true };
    owned.set = new Set(['shop_item:frame-gold', 'premium']);
    await signInWithPassword('a@example.com', 'hunter22');
    expect(s.log).toContain('native {"type":"restore"}');
  });
});
