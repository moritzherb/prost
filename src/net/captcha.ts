import { t } from '../i18n';

/*
 * An optional CAPTCHA in front of Supabase's sign-in (docs/CAPTCHA.md). Off unless the build sets both
 * VITE_CAPTCHA_PROVIDER and VITE_CAPTCHA_SITE_KEY; off, nothing of it loads and nothing changes.
 *
 * The phone only gets a token from the provider and hands it on. Supabase checks that token with the
 * provider, using the secret key that exists only there, before it makes a guest or signs anyone in.
 */

type Why = 'unanswered' | 'failed';
interface Challenge {
  token: (token: string) => void;
  fail: (why: Why) => void;
  /** The provider wants the player to do something: no more hurry. `card`: in our card, not a window of its own. */
  ask: (card: boolean) => void;
}
interface Provider {
  src: string;
  /** Start a challenge in `box`; returns how to take it away again. */
  start: (box: HTMLElement, sitekey: string, on: Challenge) => () => void;
}

interface Turnstile {
  render: (box: HTMLElement, options: Record<string, unknown>) => string | null | undefined;
  remove: (id: string) => void;
}
interface HCaptcha {
  render: (box: HTMLElement, options: Record<string, unknown>) => string;
  execute: (id: string, options: { async: true }) => Promise<{ response: string }>;
  remove: (id: string) => void;
}
const page = () => window as unknown as { turnstile: Turnstile; hcaptcha: HCaptcha; prostCaptcha?: () => void };

/** The two that Supabase can check. The build refuses any other name (vite.config.ts). */
const PROVIDERS: Record<string, Provider | undefined> = {
  turnstile: {
    src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
    start(box, sitekey, on) {
      const api = page().turnstile;
      const id = api.render(box, {
        sitekey,
        appearance: 'interaction-only',
        // One challenge, one answer: whoever asked decides about trying again.
        retry: 'never',
        'refresh-expired': 'never',
        'refresh-timeout': 'never',
        'response-field': false,
        callback: on.token,
        'before-interactive-callback': () => on.ask(true),
        'timeout-callback': () => on.fail('unanswered'),
        'expired-callback': () => on.fail('failed'),
        'unsupported-callback': () => on.fail('failed'),
        'error-callback': () => {
          on.fail('failed');
          return true;
        },
      });
      if (id == null) throw new Error('failed');
      return () => api.remove(id);
    },
  },
  hcaptcha: {
    src: 'https://js.hcaptcha.com/1/api.js?render=explicit&recaptchacompat=off',
    start(box, sitekey, on) {
      const api = page().hcaptcha;
      const id = api.render(box, { sitekey, size: 'invisible', 'open-callback': () => on.ask(false) });
      api.execute(id, { async: true }).then(
        (r) => on.token(r.response),
        (e: unknown) => on.fail(/challenge-(closed|expired)/.test(String((e as Error | null)?.message ?? e)) ? 'unanswered' : 'failed'),
      );
      return () => api.remove(id);
    },
  },
};

const provider = PROVIDERS[((import.meta.env.VITE_CAPTCHA_PROVIDER as string | undefined) ?? '').trim()];
const siteKey = ((import.meta.env.VITE_CAPTCHA_SITE_KEY as string | undefined) ?? '').trim();
export const captchaOn = Boolean(provider && siteKey);

/** Supabase refused the token (`captcha_failed`), or could not reach the provider to check it (a 500 that only says so in words). */
export const captchaDown = (error: { code?: string; message?: string } | null | undefined) => /captcha/i.test(`${error?.code} ${error?.message}`);

/** The longest a challenge may take while nobody is asked anything (loading included), and while someone is. */
const SILENT_MS = 20_000;
const ASKED_MS = 120_000;
/** After a player didn't answer, no guest asks again for this long. */
const QUIET_MS = 5 * 60_000;
let quietUntil = 0;

let loading: Promise<void> | null = null;
function loaded(src: string) {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    page().prostCaptcha = resolve;
    script.src = `${src}&onload=prostCaptcha`;
    script.async = true;
    script.onerror = () => {
      script.remove();
      loading = null;
      reject(new Error('failed'));
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * The options for one sign-in call: a fresh token (each works once and only for a short time), or
 * nothing when the CAPTCHA is off. Throws when there is no token: 'unanswered' or 'failed'.
 * `asked`: the player pressed a button for this, so it may ask again even if they just said no.
 */
export async function captcha(asked = false): Promise<{ captchaToken?: string }> {
  if (!provider || !siteKey) return {};
  if (!asked && Date.now() < quietUntil) throw new Error('unanswered');

  const card = document.createElement('div');
  card.className = 'captcha-card';
  const text = document.createElement('p');
  text.setAttribute('role', 'status');
  const box = document.createElement('div');
  const no = document.createElement('button');
  no.type = 'button';
  no.className = 'text-btn';
  no.textContent = t('Not now');
  card.append(text, box, no);
  document.body.append(card);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop: (() => void) | undefined;
  try {
    const captchaToken = await new Promise<string>((resolve, reject) => {
      const fail = (why: Why) => reject(new Error(why));
      no.onclick = () => fail('unanswered');
      timer = setTimeout(fail, SILENT_MS, 'failed');
      let over = false;
      const on: Challenge = {
        token: (token) => {
          over = true;
          if (token) resolve(token);
          else fail('failed');
        },
        fail: (why) => {
          over = true;
          fail(why);
        },
        ask: (inCard) => {
          if (over) return;
          clearTimeout(timer);
          timer = setTimeout(fail, ASKED_MS, 'unanswered');
          if (!inCard) return;
          card.classList.add('open');
          text.textContent = t('Quick check that you’re a person.');
        },
      };
      loaded(provider.src).then(() => {
        // Too late (timed out while loading): the card is gone already.
        if (card.isConnected) stop = provider.start(box, siteKey, on);
      }).catch(() => fail('failed'));
    });
    quietUntil = 0;
    return { captchaToken };
  } catch (e) {
    if (!asked && (e as Error).message === 'unanswered') quietUntil = Date.now() + QUIET_MS;
    throw e;
  } finally {
    clearTimeout(timer);
    try {
      stop?.();
    } catch {
      // The provider already took its widget away.
    }
    card.remove();
  }
}
