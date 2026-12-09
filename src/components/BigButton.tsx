import type { ReactNode } from 'react';
import { t } from '../i18n';
import { buzz, sfx } from '../lib/fx';

export type ButtonVariant = 'primary' | 'light' | 'glass' | 'danger';

interface Props {
  children: ReactNode;
  onClick?: () => void;
  variant?: ButtonVariant;
  size?: 'md' | 'lg' | 'xl';
  disabled?: boolean;
  /** Waiting on a request this button started: says so and takes no second tap. */
  busy?: boolean;
  className?: string;
  ariaLabel?: string;
  /** "submit" for the button that sends its form (Enter does the same). */
  type?: 'button' | 'submit';
}

/** Big pill button. Easy to hit even with a drink in the other hand. */
export default function BigButton({ children, onClick, variant = 'primary', size = 'lg', disabled, busy, className = '', ariaLabel, type = 'button' }: Props) {
  return (
    <button
      type={type}
      aria-label={ariaLabel}
      className={`big-btn big-btn-${size} big-btn-${variant} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      onClick={() => {
        sfx.pop();
        buzz();
        onClick?.();
      }}
    >
      {busy ? t('One moment…') : children}
    </button>
  );
}
