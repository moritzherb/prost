import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RowIcon } from './Icons';
import { getLang, t } from '../i18n';
import {
  AccountError,
  cleanOtp,
  deleteAccount,
  finishRecovery,
  looksLikeEmail,
  PASSWORD_MIN,
  providerSignIn,
  providersOffered,
  refreshAccount,
  resumeMerge,
  sendCode,
  sendRecovery,
  setPassword,
  setUsername,
  signInWithPassword,
  signOut,
  USERNAME,
  useAccount,
  verifyCode,
  type Pending,
  type Provider,
} from '../net/account';
import { CloudError } from '../net/cloud';
import BigButton from './BigButton';
import { captchaProblem } from './CloudBits';
import SettingRow from './SettingRow';
import Sheet from './Sheet';

/** What went wrong with an account step, in words. */
export function accountMessage(e: unknown) {
  const kind = e instanceof AccountError || e instanceof CloudError ? e.kind : 'failed';
  switch (kind) {
    case 'offline':
      return t('No connection. Try again with internet.');
    case 'bad-email':
      return t('That doesn’t look like an e-mail address.');
    case 'bad-code':
      return t('That code is wrong or has expired. Check it, or ask for a new one.');
    case 'no-account':
      return t('There’s no account with this e-mail yet.');
    case 'wrong-password':
      return t('E-mail or password is wrong.');
    case 'weak-password':
      return t('Use at least {n} characters, and nothing too easy to guess.', { n: PASSWORD_MIN });
    case 'same-password':
      return t('That’s your current password. Pick a new one.');
    case 'reauth':
      return t('For safety, sign in again with a code first, then change your password.');
    case 'too-many':
      return t('Too many tries. Wait a few minutes, then try again.');
    case 'taken':
      return t('That username is taken.');
    case 'bad-name':
      return t('3 to 20 letters, digits, _ or . (no spaces).');
    case 'too-soon':
      return t('You changed your username recently. You can change it again later.');
    case 'mismatch':
      return t('That doesn’t match. Type it exactly as shown.');
    case 'cancelled':
      return '';
    case 'identity-taken':
      return t('That account is already used by another prost account.');
    case 'captcha':
      return t('The security check didn’t go through. Try again.');
    case 'captcha-down':
      return captchaProblem(e)!;
    default:
      return t('That didn’t work. Try again in a moment.');
  }
}

type Open = 'sign-in' | 'username' | 'password' | 'sign-out' | 'delete' | null;

/** Settings → Account: a guest makes an account or signs in; an account manages its name, password, sign-out and deletion. */
export default function AccountSection() {
  const account = useAccount();
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  useEffect(() => {
    void resumeMerge().finally(() => refreshAccount().catch(() => {}));
  }, []);
  const changeable = account.changeableAt ? new Date(account.changeableAt).toLocaleDateString(getLang(), { dateStyle: 'medium' }) : null;
  return (
    <section className="section">
      <h2 className="section-title">{t('Account')}</h2>
      {account.permanent ? (
        <>
          <p className="fine-print">{t('Signed in as {who}.', { who: account.username ? `@${account.username}` : (account.email ?? '') })}</p>
          <div className="settings-list">
            <SettingRow icon={<RowIcon name="pass" />} tone="blue" label={account.username ? `@${account.username}` : t('Pick a username')} hint={changeable ? t('Can change again on {date}', { date: changeable }) : t('How friends find you')} onClick={() => setOpen('username')} />
            {(['apple', 'google'] as const)
              .filter((p) => providersOffered()[p] && !account.providers.includes(p))
              .map((p) => (
                <ConnectRow key={p} provider={p} />
              ))}
            <SettingRow icon={<RowIcon name="lock" />} tone="grey" label={t('Password')} hint={account.email ? t('For {email}. Optional: a code always works too.', { email: account.email }) : t('Optional: a code always works too')} onClick={() => setOpen('password')} />
            <SettingRow icon={<RowIcon name="restore" />} tone="orange" label={t('Sign out')} hint={t('On this phone only')} onClick={() => setOpen('sign-out')} />
            <SettingRow icon={<RowIcon name="trash" />} tone="red" label={t('Delete account')} hint={t('Your account and everything in it on the server')} onClick={() => setOpen('delete')} />
          </div>
        </>
      ) : (
        <>
          <p className="fine-print">{t('Keep your stats, friends and purchases with you on every phone. Your players and settings stay as they are.')}</p>
          <div className="settings-list">
            <SettingRow icon={<RowIcon name="pass" />} tone="blue" label={t('Create an account or sign in')} hint={account.pendingEmail ? t('Code sent to {email}', { email: account.pendingEmail }) : t('With your e-mail')} onClick={() => setOpen('sign-in')} />
          </div>
        </>
      )}
      <SignInSheet open={open === 'sign-in'} onClose={close} onUpgraded={() => setOpen('username')} />
      <UsernameSheet open={open === 'username'} onClose={close} current={account.username} locked={!!changeable} />
      <PasswordSheet open={open === 'password'} onClose={close} />
      <SignOutSheet open={open === 'sign-out'} onClose={close} />
      <DeleteSheet open={open === 'delete'} onClose={close} confirm={account.username ?? account.email ?? ''} />
    </section>
  );
}

/** Making an account (or signing in) in a box over the page: with Apple, Google or an e-mail, then its username. */
export function AccountBox({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [made, setMade] = useState(false);
  const close = () => (setMade(false), onClose());
  return (
    <>
      <SignInSheet open={open && !made} onClose={close} onUpgraded={() => setMade(true)} />
      <UsernameSheet open={open && made} onClose={close} current={null} locked={false} />
    </>
  );
}

/** Making an account (or signing in) right on the page that needs one, in the usual way. `onDone`: it is made, with or without a username. */
export function MakeAccount({ why, onDone }: { why: string; onDone: () => void }) {
  const [made, setMade] = useState(false);
  return (
    <section className="hub-card make-account">
      <h2>{made ? t('Pick a username') : t('Make an account')}</h2>
      {!made && <p className="setting-hint">{why}</p>}
      {made ? <UsernameSheet onPage open onClose={onDone} current={null} locked={false} /> : <SignInSheet onPage open onClose={() => {}} onUpgraded={() => setMade(true)} />}
    </section>
  );
}

const PROVIDER_LABEL: Record<Provider, string> = { apple: 'Apple', google: 'Google' };

/** An account adds Apple or Google as another way to sign in. */
function ConnectRow({ provider }: { provider: Provider }) {
  const [note, setNote] = useState('');
  return (
    <SettingRow
      icon={<RowIcon name="pass" />}
      tone="blue"
      label={t('Connect {provider}', { provider: PROVIDER_LABEL[provider] })}
      hint={<span aria-live="polite">{note || t('Another way to sign in')}</span>}
      disabled={note === '…'}
      onClick={() => {
        setNote('…');
        providerSignIn(provider).then(
          () => setNote(''),
          (e) => setNote(accountMessage(e)),
        );
      }}
    />
  );
}

// Google's "G", as its sign-in branding asks for.
const GoogleG = () => (
  <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

/** "Continue with Apple / Google" (store app only), in each provider's own button style. */
function ProviderButtons({ onError, onLinked }: { onError: (text: string) => void; onLinked: () => void }) {
  const offered = providersOffered();
  const [busy, setBusy] = useState<Provider | null>(null);
  const list = (['apple', 'google'] as const).filter((p) => offered[p]);
  if (!list.length) return null;
  return (
    <div className="friends-add">
      {list.map((p) => (
        <button
          key={p}
          type="button"
          className={`provider-btn provider-${p}`}
          disabled={busy != null}
          aria-busy={busy === p}
          onClick={() => {
            setBusy(p);
            onError('');
            providerSignIn(p).then(
              (r) => {
                setBusy(null);
                if (r === 'linked') onLinked();
              },
              (e) => {
                onError(accountMessage(e));
                setBusy(null);
              },
            );
          }}
        >
          {/* U+F8FF is the Apple logo in Apple's system font; Apple sign-in is only offered on iPhones. */}
          {p === 'apple' ? <span aria-hidden="true">{'\uF8FF'}</span> : <GoogleG />}
          {t('Continue with {provider}', { provider: PROVIDER_LABEL[p] })}
        </button>
      ))}
    </div>
  );
}

/** One step of a sheet: a form whose button runs `run`, showing busy and what went wrong. */
function Step({ children, button, ready, run, variant = 'primary' }: { children: ReactNode; button: string; ready: boolean; run: () => Promise<unknown>; variant?: 'primary' | 'danger' }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form
      className="friends-add account-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready || busy) return;
        setBusy(true);
        setError('');
        run().then(
          () => setBusy(false),
          (x) => {
            setError(accountMessage(x));
            setBusy(false);
          },
        );
      }}
    >
      {children}
      {error && (
        <p className="fine-print cloud-error" role="alert">
          {error}
        </p>
      )}
      <BigButton type="submit" variant={variant} busy={busy} disabled={!ready}>
        {button}
      </BigButton>
    </form>
  );
}

const EmailInput = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <input className="friends-input" type="email" name="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" placeholder={t('E-mail')} aria-label={t('E-mail')} value={value} maxLength={254} onChange={(e) => onChange(e.target.value)} />
);

const PasswordInput = ({ value, onChange, fresh }: { value: string; onChange: (v: string) => void; fresh?: boolean }) => (
  <input className="friends-input" type="password" name={fresh ? 'new-password' : 'password'} autoComplete={fresh ? 'new-password' : 'current-password'} enterKeyHint="go" placeholder={fresh ? t('New password') : t('Password')} aria-label={fresh ? t('New password') : t('Password')} value={value} maxLength={72} onChange={(e) => onChange(e.target.value)} />
);

type SignStep = { at: 'email' } | { at: 'password' } | { at: 'forgot' } | { at: 'code'; pending: Pending } | { at: 'new-password' } | { at: 'choose-password' };

/** `onPage`: its steps stand on the page itself (MakeAccount), without the sheet. */
function SignInSheet({ open, onClose, onUpgraded, onPage }: { open: boolean; onClose: () => void; onUpgraded: () => void; onPage?: boolean }) {
  const [step, setStep] = useState<SignStep>({ at: 'email' });
  const [email, setEmail] = useState('');
  const [password, setPw] = useState('');
  const [code, setCode] = useState('');
  const [providerError, setProviderError] = useState('');
  const reset = () => {
    setStep({ at: 'email' });
    setPw('');
    setCode('');
  };
  // With the recovery code the phone is the account's. Closed or left before the new password, even
  // while the code is still being checked, the app has to start again as that account.
  const here = useRef(false);
  useEffect(() => {
    here.current = open;
    return () => {
      here.current = false;
      void finishRecovery(null);
    };
  }, [open]);
  const closeAll = () => {
    // Closing at the password step: the account exists already, go on to its username.
    if (step.at === 'choose-password') return (reset(), onUpgraded());
    reset();
    onClose();
  };
  const toCode = (pending: Pending) => {
    setCode('');
    setStep({ at: 'code', pending });
  };
  const byEmail = t('Continue with {provider}', { provider: t('E-mail') });
  const steps = (
    <>
      {step.at === 'email' && (
        <>
          <ProviderButtons
            onError={setProviderError}
            onLinked={() => {
              reset();
              onUpgraded();
            }}
          />
          {providerError && (
            <p className="fine-print cloud-error" role="alert">
              {providerError}
            </p>
          )}
          {(providersOffered().apple || providersOffered().google) && <p className="or-line">{t('or')}</p>}
          <Step button={byEmail} ready={looksLikeEmail(email)} run={() => sendCode(email).then(toCode)}>
            <EmailInput value={email} onChange={setEmail} />
          </Step>
          <p className="fine-print">{t('New here or back again: we send you a 6-digit code.')}</p>
          <button type="button" className="text-btn" onClick={() => setStep({ at: 'password' })}>
            {t('Sign in with password')}
          </button>
        </>
      )}
      {step.at === 'password' && (
        <>
          <p className="lead">{t('Sign in to your account. What this phone earned joins it.')}</p>
          <Step button={t('Sign in')} ready={looksLikeEmail(email) && password.length > 0} run={() => signInWithPassword(email, password)}>
            <EmailInput value={email} onChange={setEmail} />
            <PasswordInput value={password} onChange={setPw} />
          </Step>
          <button type="button" className="text-btn" onClick={() => setStep({ at: 'forgot' })}>
            {t('Forgot password?')}
          </button>
          <button type="button" className="text-btn" onClick={() => setStep({ at: 'email' })}>
            {t('Use a code instead')}
          </button>
        </>
      )}
      {step.at === 'forgot' && (
        <>
          <p className="lead">{t('We send a code to your e-mail. With it you sign in and set a new password.')}</p>
          <Step button={t('Send code')} ready={looksLikeEmail(email)} run={() => sendRecovery(email).then(toCode)}>
            <EmailInput value={email} onChange={setEmail} />
          </Step>
        </>
      )}
      {step.at === 'code' && (
        <>
          <p className="lead">{t('Type the code we sent to {email}.', { email: step.pending.email })}</p>
          <Step
            button={t('Confirm')}
            ready={cleanOtp(code).length >= 6}
            run={() =>
              verifyCode(step.pending, code).then((r) => {
                // A new account picks its password next; a code keeps working as well.
                if (r === 'upgraded') setStep({ at: 'choose-password' });
                else if (r === 'recovered') return here.current ? setStep({ at: 'new-password' }) : finishRecovery(null);
              })
            }
          >
            <input className="friends-input" type="text" name="code" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="one-time-code" enterKeyHint="go" placeholder={t('Code')} aria-label={t('Code from the e-mail')} value={code} maxLength={12} onChange={(e) => setCode(e.target.value)} />
          </Step>
          <button type="button" className="text-btn" onClick={reset}>
            {t('Use another e-mail')}
          </button>
        </>
      )}
      {step.at === 'choose-password' && (
        <>
          <p className="lead">{t('Your account is ready. Choose a password to sign in with your e-mail and password, at least {n} characters.', { n: PASSWORD_MIN })}</p>
          <Step
            button={t('Save password')}
            ready={password.length >= PASSWORD_MIN}
            run={() =>
              setPassword(password).then(() => {
                reset();
                onUpgraded();
              })
            }
          >
            <PasswordInput value={password} onChange={setPw} fresh />
          </Step>
          <button
            type="button"
            className="text-btn"
            onClick={() => {
              reset();
              onUpgraded();
            }}
          >
            {t('Later: sign in with codes for now')}
          </button>
        </>
      )}
      {step.at === 'new-password' && (
        <>
          <p className="lead">{t('You’re signed in. Set a new password, or skip and keep signing in with codes.')}</p>
          <Step button={t('Save password')} ready={password.length >= PASSWORD_MIN} run={() => finishRecovery(password)}>
            <PasswordInput value={password} onChange={setPw} fresh />
          </Step>
          <button type="button" className="text-btn" onClick={() => void finishRecovery(null)}>
            {t('Skip')}
          </button>
        </>
      )}
    </>
  );
  if (onPage) return steps;
  return (
    <Sheet open={open} onClose={closeAll} title={t('Account')} closeLabel={t('Cancel')}>
      {steps}
    </Sheet>
  );
}

function UsernameSheet({ open, onClose, current, locked, onPage }: { open: boolean; onClose: () => void; current: string | null; locked: boolean; onPage?: boolean }) {
  const [name, setName] = useState(current ?? '');
  useEffect(() => {
    if (open) setName(current ?? '');
  }, [open, current]);
  const caseOnly = !!current && name.trim().toLowerCase() === current.toLowerCase();
  const form = (
    <>
      <p className="lead">{t('Friends find you by it. 3 to 20 letters, digits, _ or . After a change, the next one is possible in 30 days.')}</p>
      {locked && !caseOnly && <p className="fine-print">{t('You changed your username recently. You can change it again later.')}</p>}
      <Step button={t('Save')} ready={USERNAME.test(name.trim()) && name.trim() !== current && (!locked || caseOnly)} run={() => setUsername(name).then(onClose)}>
        <input className="friends-input" type="text" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done" placeholder={t('Username')} aria-label={t('Username')} value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
      </Step>
    </>
  );
  if (onPage)
    return (
      <>
        {form}
        <button type="button" className="text-btn" onClick={onClose}>
          {t('Skip')}
        </button>
      </>
    );
  return (
    <Sheet open={open} onClose={onClose} title={t('Username')} closeLabel={t('Cancel')}>
      {form}
    </Sheet>
  );
}

function PasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [password, setPw] = useState('');
  const [done, setDone] = useState(false);
  const close = () => {
    setPw('');
    setDone(false);
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title={t('Password')} closeLabel={done ? t('Done') : t('Cancel')}>
      {done ? (
        <p className="lead">{t('Saved. Sign in with your e-mail and this password, or with a code.')}</p>
      ) : (
        <>
          <p className="lead">{t('Optional. At least {n} characters. Signing in with a code keeps working.', { n: PASSWORD_MIN })}</p>
          <Step button={t('Save password')} ready={password.length >= PASSWORD_MIN} run={() => setPassword(password).then(() => setDone(true))}>
            <PasswordInput value={password} onChange={setPw} fresh />
          </Step>
        </>
      )}
    </Sheet>
  );
}

function SignOutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState<'keep' | 'clear' | null>(null);
  const [error, setError] = useState('');
  const go = (clear: boolean) => {
    setBusy(clear ? 'clear' : 'keep');
    setError('');
    signOut(clear).catch((e) => {
      setError(accountMessage(e));
      setBusy(null);
    });
  };
  return (
    <Sheet open={open} onClose={onClose} title={t('Sign out')} closeLabel={t('Cancel')}>
      <p className="lead">{t('Your account stays on the server; sign in again any time. Purchases belong to the account and leave this phone with it.')}</p>
      {error && <p className="fine-print cloud-error">{error}</p>}
      <div className="friends-add">
        <BigButton busy={busy === 'keep'} disabled={busy != null} onClick={() => go(false)}>
          {t('Sign out, keep this phone’s data')}
        </BigButton>
        <BigButton variant="danger" busy={busy === 'clear'} disabled={busy != null} onClick={() => go(true)}>
          {t('Sign out and clear this phone')}
        </BigButton>
      </div>
      <p className="fine-print">{t('Clearing removes players, stats and settings from this phone, for a phone you share.')}</p>
    </Sheet>
  );
}

function DeleteSheet({ open, onClose, confirm }: { open: boolean; onClose: () => void; confirm: string }) {
  const [typed, setTyped] = useState('');
  // Apple's own sheet was closed: the next press deletes without it.
  const [noApple, setNoApple] = useState(false);
  // Deleted, but Apple still lists prost: said here, then the app starts again.
  const [last, setLast] = useState<(() => void) | null>(null);
  const apple = useAccount().providers.includes('apple');
  const close = () => {
    setTyped('');
    setNoApple(false);
    onClose();
  };
  if (last)
    return (
      <Sheet open onClose={last} title={t('Account deleted')}>
        <p className="lead">{t('One step is left: Apple still lists prost under your Apple account. Remove it on your iPhone under Settings, your name, Sign in with Apple, prost, or at account.apple.com.')}</p>
      </Sheet>
    );
  const run = () =>
    deleteAccount(typed, noApple).then(
      (step) => setLast(() => step),
      (e) => {
        if (e instanceof AccountError && e.kind === 'cancelled') setNoApple(true);
        throw e;
      },
    );
  return (
    <Sheet open={open} onClose={close} title={t('Delete account')} closeLabel={t('Cancel')}>
      <p className="lead">{t('Your account, verified stats, XP, friends, shared boards and backups are deleted from the server. This can’t be undone. What’s on this phone stays.')}</p>
      <p className="fine-print">{t('Deleting doesn’t cancel a subscription. Cancel it in your App Store or Google Play account.')}</p>
      {noApple ? (
        <p className="fine-print" role="status">
          {t('Nothing was deleted: Apple’s question was closed. Press “Delete account” again to delete without it. You then remove prost from your Apple account yourself.')}
        </p>
      ) : (
        apple && providersOffered().apple && <p className="fine-print">{t('Apple asks you once more, so that prost also loses access to your Apple account.')}</p>
      )}
      <Step button={t('Delete account')} variant="danger" ready={typed.trim().toLowerCase() === confirm.toLowerCase() && confirm !== ''} run={run}>
        <label className="fine-print" htmlFor="delete-confirm">
          {t('Type {name} to confirm.', { name: confirm })}
        </label>
        <input id="delete-confirm" className="friends-input" type="text" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done" value={typed} onChange={(e) => setTyped(e.target.value)} />
      </Step>
    </Sheet>
  );
}
