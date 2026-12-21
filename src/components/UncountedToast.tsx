import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { onUncounted } from '../progress/sessions';

/** Says when a finished game could not be counted by the server (progress/sessions.ts), on whatever screen comes next. */
export default function UncountedToast() {
  const [open, setOpen] = useState(0);
  useEffect(() => onUncounted(() => setOpen((n) => n + 1)), []);
  useEffect(() => {
    if (!open) return;
    const timeout = setTimeout(() => setOpen(0), 6000);
    return () => clearTimeout(timeout);
  }, [open]);
  return (
    <div role="status">
      {open > 0 && <div className="toast wide open">{t('Game not counted: the server couldn’t verify it. No Dice Coins or XP this time.')}</div>}
    </div>
  );
}
