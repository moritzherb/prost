import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { Die, fill } from './Dice';
import { onUncounted, type Uncounted } from '../progress/sessions';

const WHY: Record<Uncounted, () => string> = {
  server: () => t('Game not counted: the server couldn’t verify it. No {dice} or XP this time.'),
  captcha: () => t('Game not counted: the security check wasn’t finished. No {dice} or XP this time.'),
  'captcha-down': () => t('Game not counted: the security check isn’t available right now. No {dice} or XP this time.'),
};

/** Says when a finished game could not be counted by the server (progress/sessions.ts), on whatever screen comes next. */
export default function UncountedToast() {
  const [open, setOpen] = useState<{ why: Uncounted } | null>(null);
  useEffect(() => onUncounted((why) => setOpen({ why })), []);
  useEffect(() => {
    if (!open) return;
    const timeout = setTimeout(() => setOpen(null), 6000);
    return () => clearTimeout(timeout);
  }, [open]);
  return (
    <div role="status">
      {open && (
        <div className="toast wide open">
          {/* One part: .toast lays its parts out side by side, and the die would split the sentence into three. */}
          <span>{fill(WHY[open.why](), { dice: <Die /> })}</span>
        </div>
      )}
    </div>
  );
}
