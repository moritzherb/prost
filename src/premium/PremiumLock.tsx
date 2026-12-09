import type { CSSProperties, ReactNode } from 'react';
import Glyph from '../components/Glyph';
import { t } from '../i18n';
import { FEATURES, type FeatureId } from './catalog';
import { openPaywall } from './paywallStore';

/** The small closed lock and "Premium" in a locked feature's corner. Its meaning is in the label of what it sits on. */
export function LockBadge() {
  return (
    <span className="premium-badge" aria-hidden="true">
      <Glyph name="lock" />
      {t('Premium')}
    </span>
  );
}

/**
 * A Premium feature as a free user sees it: still there and readable, muted, with the lock, and a
 * tap explains it (the paywall for this feature). Unlocked: `children` as they are.
 * `children` must not be a button itself when locked (this is the button then).
 */
export function Locked({
  feature,
  locked,
  className = '',
  label,
  radio,
  style,
  children,
}: {
  feature: FeatureId;
  locked: boolean;
  className?: string;
  /** What this one is, when several items share one feature (translated); else the feature's name. */
  label?: string;
  /** One choice of a radiogroup (screen readers count it among the choices; never the checked one). */
  radio?: boolean;
  /** The button's own style (a stagger index, like the unlocked choices beside it). */
  style?: CSSProperties;
  children: ReactNode;
}) {
  if (!locked) return <>{children}</>;
  return (
    <button
      type="button"
      style={style}
      {...(radio ? { role: 'radio', 'aria-checked': false } : {})}
      className={`${className} premium-locked`.trim()}
      aria-label={`${label ?? t(FEATURES[feature].name)}. ${t('Premium feature, locked. Tap to learn more.')}`}
      onClick={() => openPaywall(feature)}
    >
      <span className="premium-muted">{children}</span>
      <LockBadge />
    </button>
  );
}
