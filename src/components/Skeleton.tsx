import type { CSSProperties, ReactNode } from 'react';
import { t } from '../i18n';

/**
 * Grey placeholders in the shape of content that is on its way. Only for real waits (a request in
 * flight), never as a pause of their own. They fade in late (see .skel in global.css), so an answer
 * that comes fast never shows them. Hidden from screen readers: the wrapper says "Loading…" once.
 */
export function Skeleton({ width, height, round, className }: { width?: string; height?: string; round?: boolean; className?: string }) {
  return <span className={`skel${round ? ' skel-round' : ''}${className ? ` ${className}` : ''}`} style={{ width, height } as CSSProperties} aria-hidden="true" />;
}

/** Lines of text; the last one shorter, as a paragraph ends. */
export function SkeletonText({ lines = 1, width }: { lines?: number; width?: string }) {
  return (
    <span className="skel-text" aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={i === lines - 1 && lines > 1 ? '60%' : width} />
      ))}
    </span>
  );
}

/** A face, the size of the friends' faces (34px). */
export const SkeletonAvatar = ({ size = '34px' }: { size?: string }) => <Skeleton width={size} height={size} round />;

/** A row of a list: a face, a name and a hint, like a friend or a leaderboard row. */
export function SkeletonRow() {
  return (
    <span className="skel-row" aria-hidden="true">
      <SkeletonAvatar />
      <span className="skel-text">
        <Skeleton width="45%" />
        <Skeleton width="30%" height="0.7em" />
      </span>
    </span>
  );
}

/** A card of the hub's kind (.hub-card), holding whatever placeholders the content has. */
export const SkeletonCard = ({ children }: { children: ReactNode }) => <div className="hub-card skel-card">{children}</div>;

/** Wraps a screen's placeholders: one polite "Loading…" for screen readers, nothing to tap. */
export function SkeletonGroup({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div className="skel-group" role="status" aria-busy="true">
      <span className="sr-only">{label ?? t('Loading…')}</span>
      {children}
    </div>
  );
}

/** Rows standing in for a list that is loading. */
export const SkeletonList = ({ rows = 3 }: { rows?: number }) => (
  <SkeletonGroup>
    {Array.from({ length: rows }, (_, i) => (
      <SkeletonRow key={i} />
    ))}
  </SkeletonGroup>
);
