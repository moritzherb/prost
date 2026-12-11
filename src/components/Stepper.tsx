import { t } from '../i18n';

/** A number setting: − and + around its value. */
export default function Stepper({ label, value, min, max, step = 1, name, onChange }: { label: string; value: number; min: number; max: number; step?: number; name: (n: number) => string; onChange: (n: number) => void }) {
  return (
    <div className="nf-opt nf-stepper" role="group" aria-label={label}>
      <span className="nf-opt-label">{label}</span>
      <button type="button" className="nf-pill" aria-label={`${label}: ${t('Less')}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        −
      </button>
      <output className="nf-stepper-value" aria-live="polite">
        {name(value)}
      </output>
      <button type="button" className="nf-pill" aria-label={`${label}: ${t('More')}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        +
      </button>
    </div>
  );
}
