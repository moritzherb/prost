import { useEffect, useState } from 'react';
import { t } from '../i18n';
import BigButton from './BigButton';
import { buzz, sfx } from '../lib/fx';
import { useShareNote } from '../lib/share';
import { CloudError } from '../net/cloud';

/** What to say when the CAPTCHA (net/captcha.ts) is what stopped it; null for anything else. */
export function captchaProblem(e: unknown) {
  const kind = (e as { kind?: unknown } | null)?.kind;
  if (kind === 'captcha-down') return t('The security check isn’t available right now, so this doesn’t work yet. Nothing is lost. Try again in a few minutes.');
  if (kind === 'captcha') return t('This needs a quick security check first. Try again in a few minutes.');
  return null;
}

/** What went wrong talking to the server, in words. */
export function cloudMessage(e: unknown) {
  const kind = e instanceof CloudError ? e.kind : 'failed';
  if (kind === 'offline') return t('No connection. Try again with internet.');
  if (kind === 'not-found') return t('Nothing found under this code.');
  if (kind === 'too-big') return t('Too big to save.');
  if (kind === 'premium') return t('Sharing needs prost Premium.');
  return captchaProblem(e) ?? t('That didn’t work. Try again in a moment.');
}

/** A call to the server while a sheet is open: busy, then its result or what went wrong, and a way to try again. */
export function useCloud<T>(run: (() => Promise<T>) | null) {
  const [state, setState] = useState<{ busy: boolean; value?: T; error?: string }>({ busy: !!run });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!run) return;
    let alive = true;
    setState({ busy: true });
    run().then(
      (value) => alive && setState({ busy: false, value }),
      (e) => alive && setState({ busy: false, error: cloudMessage(e) }),
    );
    return () => {
      alive = false;
    };
  }, [run, attempt]);
  return { ...state, retry: () => setAttempt((n) => n + 1) };
}

/**
 * A sheet's code on its way: a placeholder built like the code card, holding an invisible code of the
 * same length (`sample`), so it is exactly as tall as the card, wrapped lines included. Or what went
 * wrong and a retry.
 */
export function CodePending({ busy, error, sample, onRetry }: { busy: boolean; error?: string; sample: string; onRetry: () => void }) {
  if (busy)
    return (
      <div role="status" aria-busy="true">
        <span className="sr-only">{t('Loading…')}</span>
        <div className="cloud-code skel cloud-code-skel" aria-hidden="true">
          <span className="cloud-code-value">{sample}</span>
          <span className="text-btn cloud-send">{t('Send it')}</span>
        </div>
      </div>
    );
  if (!error) return null;
  return (
    <>
      <p className="lead">{error}</p>
      <BigButton variant="light" onClick={onRetry}>
        {t('Try again')}
      </BigButton>
    </>
  );
}

/** A code shown big, to read out, and a button to send it on. */
export function CodeCard({ code, text }: { code: string; text: string }) {
  const [note, share] = useShareNote();
  const send = () => {
    sfx.pop();
    buzz();
    return share({ text, copy: code });
  };
  return (
    <div className="cloud-code">
      <span className="cloud-code-value">{code}</span>
      <button type="button" className={`text-btn cloud-send${note === 'copied' ? ' confirmed' : ''}`} onClick={() => void send()}>
        <span key={note ?? 'send'} className="swap-in" aria-live="polite">
          {note === 'copied' ? t('Copied') : note === 'failed' ? t('Couldn’t copy') : t('Send it')}
        </span>
      </button>
    </div>
  );
}

/** Type a code, then go. */
export function CodeForm({ length, label, busy, onSubmit }: { length: number; label: string; busy: boolean; onSubmit: (code: string) => void }) {
  const [code, setCode] = useState('');
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (
    <form
      className="join-row"
      onSubmit={(e) => {
        e.preventDefault();
        if (clean.length >= length && !busy) onSubmit(clean);
      }}
    >
      <input
        type="search"
        name="prost-code"
        className="code-input"
        value={code}
        placeholder={t('Code')}
        maxLength={length + Math.floor(length / 4)}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        enterKeyHint="go"
        aria-label={label}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
      />
      <button type="submit" className="join-btn" disabled={clean.length < length || busy}>
        {busy ? '…' : t('Go')}
      </button>
    </form>
  );
}
