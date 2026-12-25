import type { CSSProperties, ReactNode } from 'react';
import { ChevronIcon } from './Icons';

/** What colour a setting's icon has: an iPhone's own colours for its settings, lighter on Android (screens/Settings.css). */
export const TONES = { red: '#ff3b30', orange: '#ff9500', green: '#34c759', teal: '#30b0c7', blue: '#0088ff', indigo: '#5856d6', purple: '#af52de', pink: '#ff2d55', grey: '#8e8e93' };
export type Tone = keyof typeof TONES;

interface Props {
  icon?: ReactNode;
  tone?: Tone;
  label: string;
  hint?: ReactNode;
  /** What is set, at the right. */
  value?: string;
  /** It turns something on or off. */
  on?: boolean;
  /** It leads somewhere: an arrow at the right. */
  leads?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** One setting: its icon, its name with what it does under it, and what is set. */
export default function SettingRow({ icon, tone = 'grey', label, hint, value, on, leads, disabled, onClick }: Props) {
  const flips = on !== undefined;
  return (
    <button type="button" role={flips ? 'switch' : undefined} aria-checked={on} disabled={disabled} className={`setting-row${on ? ' on' : ''}`} onClick={onClick}>
      {icon && (
        <span className="setting-emoji" style={{ '--tone': TONES[tone] } as CSSProperties} aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="setting-text">
        <span className="setting-label">{label}</span>
        {hint && <span className="setting-hint">{hint}</span>}
      </span>
      {value && <span className="setting-value">{value}</span>}
      {flips && (
        <span className="switch">
          <span className="switch-knob" />
        </span>
      )}
      {leads && (
        <span className="look-chevron" aria-hidden="true">
          <ChevronIcon />
        </span>
      )}
    </button>
  );
}
