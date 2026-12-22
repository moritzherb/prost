import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AccountError } from '../net/account';
import AccountSection, { accountMessage } from './AccountSection';

describe('Settings → Account', () => {
  it('a guest is offered one way in, and nothing an account has', () => {
    const out = renderToStaticMarkup(<AccountSection />);
    expect(out).toContain('Create an account or sign in');
    expect(out).not.toContain('Delete account');
    expect(out).not.toContain('Sign out');
  });

  it('says each failure in words, never a raw code', () => {
    const kinds = ['offline', 'bad-email', 'bad-code', 'no-account', 'wrong-password', 'weak-password', 'same-password', 'reauth', 'too-many', 'taken', 'bad-name', 'too-soon', 'mismatch', 'identity-taken', 'failed'] as const;
    const texts = kinds.map((k) => accountMessage(new AccountError(k)));
    expect(new Set(texts).size).toBe(kinds.length);
    for (const [i, text] of texts.entries()) expect(text).not.toBe(kinds[i]);
    expect(accountMessage(new Error('x'))).toBe(accountMessage(new AccountError('failed')));
  });
});
