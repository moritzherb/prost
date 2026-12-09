import { useId } from 'react';
import { t } from '../i18n';
import type { FeatureId } from '../premium/catalog';
import { openPaywall } from '../premium/paywallStore';
import { ChevronIcon } from './Icons';

export interface SelectOption<T extends string> {
  id: T;
  name: string;
  /** Premium the user doesn't have: picking it opens the paywall and keeps the current choice. */
  locked?: FeatureId;
  disabled?: boolean;
}

/**
 * A setting with many choices as a dropdown: the phone's own picker (a wheel on iOS, a list on
 * Android), so it reads well at any width and with any font size.
 */
export default function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: SelectOption<T>[]; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <div className="nf-opt select-row">
      <label className="nf-opt-label" htmlFor={id}>
        {label}
      </label>
      <span className="select-wrap">
        <select
          id={id}
          className="select"
          value={value}
          onChange={(e) => {
            const picked = options.find((o) => o.id === e.target.value);
            if (!picked) return;
            if (picked.locked) {
              // A controlled select snaps back to `value` on the next render.
              e.target.value = value;
              openPaywall(picked.locked);
              return;
            }
            onChange(picked.id);
          }}
        >
          {options.map((o) => (
            <option key={o.id} value={o.id} disabled={o.disabled}>
              {o.locked ? `${o.name} · ${t('Premium')}` : o.name}
            </option>
          ))}
        </select>
        <span className="select-chevron" aria-hidden>
          <ChevronIcon />
        </span>
      </span>
    </div>
  );
}
