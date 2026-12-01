import { useState, type CSSProperties } from 'react';
import Sheet from '../components/Sheet';
import { t } from '../i18n';
import { COSMETICS, owns, selectCosmetic, selectedCosmetic } from './cosmetics';
import { Locked } from './PremiumLock';
import { useEntitlements } from './store';

/** Card backs: every design on a little card, the one in use marked. Premium ones locked but on show. */
export default function CardBacks({ open, onClose }: { open: boolean; onClose: () => void }) {
  const owned = useEntitlements();
  // Re-read on every pick and every change of what's owned (an expired pick shows Classic).
  const [, setPicks] = useState(0);
  const current = selectedCosmetic('card-back', owned);
  return (
    <Sheet open={open} onClose={onClose} title={t('Card backs')} closeLabel={t('Done')}>
      <p className="cos-lead">{t('For every card game. Only the look changes, never the game.')}</p>
      <div className="cos-grid" role="radiogroup" aria-label={t('Card backs')}>
        {COSMETICS.filter((c) => c.category === 'card-back').map((c) => {
          const inner = (
            <>
              <span className={`cos-card cos-back-${c.id}`} style={{ '--cw': '64px' } as CSSProperties} aria-hidden="true" />
              <span className="cos-name">{t(c.name)}</span>
            </>
          );
          if (!owns(c, owned))
            return (
              <Locked key={c.id} feature="cosmetics.card-backs" locked className="cos-tile" label={t(c.name)}>
                {inner}
              </Locked>
            );
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={current === c.id}
              className={`cos-tile${current === c.id ? ' on' : ''}`}
              onClick={() => selectCosmetic('card-back', c.id, owned) && setPicks((n) => n + 1)}
            >
              {inner}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
