import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/* The optional CAPTCHA (captcha.ts) and the calls that use it. The providers here are fakes: no real one is asked. */

vi.stubEnv('VITE_SUPABASE_URL', 'http://fake.supabase.test');
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'key');

/** Just enough of a page: elements that know their parent, and scripts that load or don't. */
class El {
  children: El[] = [];
  parent: El | null = null;
  classList = { add: (c: string) => void (this.className += ` ${c}`) };
  className = '';
  textContent = '';
  src = '';
  onclick?: () => void;
  onerror?: () => void;
  get isConnected(): boolean {
    return this === body || this === head || !!this.parent?.isConnected;
  }
  setAttribute() {}
  append(...els: El[]) {
    for (const el of els) {
      el.parent = this;
      this.children.push(el);
      if (el.src) scripts.push(el.src), queueMicrotask(() => (blocked ? el.onerror?.() : (globalThis as unknown as { prostCaptcha: () => void }).prostCaptcha()));
    }
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
}
let body: El, head: El, scripts: string[], blocked: boolean;

/** What the fake provider does with each challenge, in order; the last one repeats. */
type Act = 'token' | 'fail' | 'expire' | 'leave' | 'ask' | 'silent' | 'empty';
let acts: Act[];
let given: number, removed: number;
const nextAct = () => (acts.length > 1 ? acts.shift()! : acts[0]);
type Options = Record<string, (x?: unknown) => void>;

const turnstile = {
  render(_: El, o: Options) {
    const act = nextAct();
    queueMicrotask(() => {
      if (act === 'token') o.callback(`t${++given}`);
      if (act === 'empty') o.callback('');
      if (act === 'fail') o['error-callback']('300010');
      if (act === 'expire') o['expired-callback']();
      if (act === 'leave') o['before-interactive-callback'](), o['timeout-callback']();
      if (act === 'ask') o['before-interactive-callback']();
    });
    return 'w';
  },
  remove: () => void removed++,
};
let opened: (() => void) | undefined;
const hcaptcha = {
  render: (_: El, o: Options) => ((opened = o['open-callback']), 'w'),
  execute: async () => {
    const act = nextAct();
    if (act === 'token') return { response: `t${++given}` };
    if (act === 'empty') return { response: '' };
    if (act === 'leave') return opened?.(), Promise.reject('challenge-closed');
    if (act === 'expire') return Promise.reject(new Error('challenge-expired'));
    if (act === 'fail') return Promise.reject(new Error('network-error'));
    return new Promise(() => {});
  },
  remove: () => void removed++,
};

const auth = {
  sent: [] as unknown[],
  session: false,
  refuse: 0,
  getSession: async () => ({ data: { session: auth.session ? {} : null }, error: null }),
  signInAnonymously: async (x: unknown) => {
    auth.sent.push(x);
    if (auth.refuse-- > 0) return { error: { code: 'captcha_failed', status: 400 } };
    auth.session = true;
    return { error: null };
  },
};
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ auth }) }));

const use = async (provider: string, key = 'site') => {
  vi.stubEnv('VITE_CAPTCHA_PROVIDER', provider);
  vi.stubEnv('VITE_CAPTCHA_SITE_KEY', key);
  vi.resetModules();
  return { ...(await import('./captcha')), ...(await import('./cloud')) };
};
const card = () => body.children[0];

beforeEach(() => {
  [body, head] = [new El(), new El()];
  [scripts, blocked, acts, given, removed] = [[], false, ['token'], 0, 0];
  Object.assign(auth, { sent: [], session: false, refuse: 0 });
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { createElement: () => new El(), body, head });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('turnstile', turnstile);
  vi.stubGlobal('hcaptcha', hcaptcha);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('switched off', () => {
  it.each([
    ['', ''],
    ['turnstile', ''],
    ['', 'site'],
    ['other', 'site'],
  ])('stays off with provider "%s" and key "%s": the guest is made as ever, nothing loads', async (provider, key) => {
    const { captchaOn, signedIn } = await use(provider, key);
    await signedIn();
    expect(captchaOn).toBe(false);
    expect(auth.sent).toEqual([{ options: {} }]);
    expect([scripts, body.children]).toEqual([[], []]);
  });
});

describe.each(['turnstile', 'hcaptcha'])('switched on, %s', (name) => {
  it('gets a token first, then the guest with it, and clears up', async () => {
    const { signedIn } = await use(name);
    await Promise.all([signedIn(), signedIn()]);
    expect(auth.sent).toEqual([{ options: { captchaToken: 't1' } }]);
    expect(scripts).toHaveLength(1);
    expect([body.children, removed]).toEqual([[], 1]);
  });

  it.each([
    ['fail', 'captcha-down'],
    ['expire', name === 'hcaptcha' ? 'captcha' : 'captcha-down'],
    ['empty', 'captcha-down'],
    ['leave', 'captcha'],
  ] as [Act, string][])('asks Supabase for no guest when the challenge ends with "%s", and says "%s"', async (act, kind) => {
    acts = [act];
    const { signedIn } = await use(name);
    await expect(signedIn()).rejects.toMatchObject({ kind });
    expect(auth.sent).toEqual([]);
    expect([body.children, removed]).toEqual([[], 1]);
  });

  it('makes no guest when Supabase refuses the token, and tries again with a new one', async () => {
    auth.refuse = 1;
    const { signedIn } = await use(name);
    await expect(signedIn()).rejects.toMatchObject({ kind: 'captcha-down' });
    expect(auth.session).toBe(false);
    await signedIn();
    expect(auth.sent).toEqual([{ options: { captchaToken: 't1' } }, { options: { captchaToken: 't2' } }]);
  });

  it('fails when the provider can’t be reached, and works once it can', async () => {
    blocked = true;
    const { signedIn } = await use(name);
    await expect(signedIn()).rejects.toMatchObject({ kind: 'captcha-down' });
    expect([auth.sent, body.children]).toEqual([[], []]);
    blocked = false;
    await signedIn();
    expect(auth.sent).toHaveLength(1);
  });

  it('says offline when the phone has no connection, whatever the check says', async () => {
    acts = ['fail'];
    vi.stubGlobal('navigator', { onLine: false });
    const { signedIn } = await use(name);
    await expect(signedIn()).rejects.toMatchObject({ kind: 'offline' });
  });

  it('gives up on a provider that never answers', async () => {
    acts = ['silent'];
    const { captcha } = await use(name);
    vi.useFakeTimers();
    const end = expect(captcha()).rejects.toThrow('failed');
    await vi.advanceTimersByTimeAsync(20_000);
    await end;
    expect(body.children).toEqual([]);
  });

  it('leaves a player who didn’t answer alone for a while, unless they ask for something themselves', async () => {
    acts = ['leave', 'token'];
    const { captcha } = await use(name);
    vi.useFakeTimers();
    await expect(captcha()).rejects.toThrow('unanswered');
    await expect(captcha()).rejects.toThrow('unanswered');
    expect(given).toBe(0);
    expect(await captcha(true)).toEqual({ captchaToken: 't1' });
  });

  it('asks again by itself after that while', async () => {
    acts = ['leave', 'token'];
    const { captcha } = await use(name);
    vi.useFakeTimers();
    await expect(captcha()).rejects.toThrow('unanswered');
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(await captcha()).toEqual({ captchaToken: 't1' });
  });
});

describe('a question for the player (turnstile)', () => {
  it('shows the card only then, with time to answer, and "Not now" ends it', async () => {
    acts = ['ask'];
    const { captcha } = await use('turnstile');
    vi.useFakeTimers();
    const end = expect(captcha()).rejects.toThrow('unanswered');
    expect(card().className).toBe('captcha-card');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(card().className).toBe('captcha-card open');
    card().children[2].onclick!();
    await end;
    expect(body.children).toEqual([]);
  });

  it('ends by itself after two minutes', async () => {
    acts = ['ask'];
    const { captcha } = await use('turnstile');
    vi.useFakeTimers();
    const end = expect(captcha()).rejects.toThrow('unanswered');
    await vi.advanceTimersByTimeAsync(121_000);
    await end;
  });
});

describe('what Supabase says about it', () => {
  it('knows a refused token, and a provider Supabase can’t reach, from anything else', async () => {
    const { captchaDown } = await use('turnstile');
    expect(captchaDown({ code: 'captcha_failed', message: 'x' })).toBe(true);
    expect(captchaDown({ code: 'unexpected_failure', message: 'captcha verification process failed' })).toBe(true);
    for (const e of [null, {}, { code: 'over_request_rate_limit' }, { code: 'unexpected_failure', message: 'Database error' }]) expect(captchaDown(e)).toBe(false);
  });
});
