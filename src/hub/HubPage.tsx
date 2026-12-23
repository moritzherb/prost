import type { ReactNode } from 'react';
import Glyph from '../components/Glyph';
import { ChevronIcon } from '../components/Icons';
import TopBar from '../components/TopBar';
import { t } from '../i18n';
import type { GlyphName } from '../lib/glyphs';
import { backTo, navigate, paths } from '../lib/router';
import { LockBadge } from '../premium/PremiumLock';

/** One Hub area's page: back to the Hub, its title, what it's for, then its sections (`centred`: in the middle of the room below). */
export function HubPage({ title, lead, className = '', centred, children }: { title: string; lead?: ReactNode; className?: string; centred?: boolean; children: ReactNode }) {
  return (
    <main className={`screen hub-page ${className}`.trim()}>
      <div className="screen-head">
        <TopBar onBack={() => navigate(backTo(paths.hub()))} />
        <h1 className="large-title">{title}</h1>
      </div>
      {lead && <p className="lead">{lead}</p>}
      {centred ? <div className="hub-centre">{children}</div> : children}
    </main>
  );
}

/**
 * A row in a Hub list, as in Settings: its icon, label and hint, a chevron when it leads somewhere.
 * `locked`: a Premium row a free user sees muted with the lock (the tap explains it, see PremiumLock).
 */
export function HubRow({
  icon,
  label,
  hint,
  onClick,
  locked,
  trailing,
}: {
  icon: GlyphName | ReactNode;
  /** Plain text when `locked` (it goes into the row's spoken label). */
  label: ReactNode;
  hint?: ReactNode;
  onClick?: () => void;
  locked?: boolean;
  trailing?: ReactNode;
}) {
  const body = (
    <>
      <span className={`setting-emoji${locked ? ' hub-muted' : ''}`} aria-hidden="true">
        {typeof icon === 'string' ? <Glyph name={icon as GlyphName} /> : icon}
      </span>
      <span className={`setting-text${locked ? ' hub-muted' : ''}`}>
        <span className="setting-label">{label}</span>
        {hint && <span className="setting-hint">{hint}</span>}
      </span>
      {locked ? (
        <LockBadge />
      ) : (
        trailing ??
        (onClick && (
          <span className="look-chevron" aria-hidden="true">
            <ChevronIcon />
          </span>
        ))
      )}
    </>
  );
  if (!onClick) return <div className="setting-row">{body}</div>;
  return (
    <button
      type="button"
      className={`setting-row${locked ? ' premium-locked' : ''}`}
      aria-label={locked ? `${label}. ${t('Premium feature, locked. Tap to learn more.')}` : undefined}
      onClick={onClick}
    >
      {body}
    </button>
  );
}

/** A titled group of rows. */
export function HubSection({ title, children, note }: { title?: ReactNode; children: ReactNode; note?: ReactNode }) {
  return (
    <section className="section hub-section">
      {title && <h2 className="section-title">{title}</h2>}
      <div className="settings-list">{children}</div>
      {note && <p className="fine-print">{note}</p>}
    </section>
  );
}

/** A settings row that turns something on or off. */
export function Switch({ label, hint, on, disabled, onToggle }: { label: string; hint: string; on: boolean; disabled?: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} className={`setting-row${on ? ' on' : ''}`} onClick={onToggle}>
      <span className="setting-text">
        <span className="setting-label">{label}</span>
        <span className="setting-hint">{hint}</span>
      </span>
      <span className="switch">
        <span className="switch-knob" />
      </span>
    </button>
  );
}
