import type { CSSProperties } from 'react';
import Avatar from '../../components/Avatar';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { pick } from '../../lib/random';
import type { Who } from './logic';

interface Seat {
  id: string;
  name: string;
  color: string;
  photo?: string;
}

/**
 * Who deals the first round, as 5000 picks who starts: the two players as chips, the dealer marked,
 * and the grey Random dealer under them. The other one starts.
 */
export default function DealerPick({ two, dealer, onPick }: { two: Seat[]; dealer: Who; onPick: (who: Who) => void }) {
  return (
    <>
      <div className="pick-grid">
        {two.map((p, i) => (
          <Tap key={p.id} className={`pick-chip${dealer === i ? ' selected' : ''}`} style={{ '--chip': p.color } as CSSProperties} onClick={() => onPick(i as Who)}>
            <span className="pick-chip-avatar">
              <Avatar name={p.name} color={p.color} photo={p.photo} />
            </span>
            <span className="pick-chip-name">{p.name}</span>
            {/* The same word in German for this game. */}
            {dealer === i && <span className="pick-chip-badge">Dealer</span>}
          </Tap>
        ))}
      </div>
      <button type="button" className="text-btn random-btn" onClick={() => onPick(pick([0, 1] as Who[]))}>
        {t('Random dealer')}
      </button>
    </>
  );
}
