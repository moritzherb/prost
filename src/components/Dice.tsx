import { Fragment, type ReactNode } from 'react';
import { getLang, t } from '../i18n';
import AppDie from './AppDie';

/** The currency's sign on its own, as "€" is for euros: the app's green die, read out as "Dice". It takes its size from the text around it. */
export const Die = () => (
  <span className="die">
    <AppDie />
    <span className="sr-only"> {t('Dice@currency')}</span>
  </span>
);

interface Props {
  n: number;
  /** A change ("+25"); a plain amount otherwise. Less than nothing always shows its minus. */
  sign?: boolean;
  /** 'compact': tight rows and small print; 'large': the amount is what the screen is about. */
  size?: 'compact' | 'normal' | 'large';
  /** What the number shows on its way to `n` (a count-up); screen readers get `n` only. */
  shown?: number;
}

/** An amount of the game's currency: the number, then the green die. Every amount in the app is shown with this. */
export default function Dice({ n, sign, size = 'normal', shown }: Props) {
  const text = (x: number) => x.toLocaleString(getLang(), { signDisplay: sign ? 'exceptZero' : 'auto' });
  return (
    <span className={`dice dice-${size}`}>
      {shown === undefined ? (
        text(n)
      ) : (
        <>
          {/* The stylesheet lays the final amount under it, unseen: nothing moves while it counts. */}
          <span className="dice-count" data-final={text(n)} aria-hidden="true">
            {text(shown)}
          </span>
          <span className="sr-only">{text(n)}</span>
        </>
      )}
      <Die />
    </span>
  );
}

/** A translated sentence with something drawn in its {placeholders}, such as an amount. */
export const fill = (text: string, nodes: Record<string, ReactNode>): ReactNode =>
  text.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? <Fragment key={i}>{nodes[part] ?? `{${part}}`}</Fragment> : part));
