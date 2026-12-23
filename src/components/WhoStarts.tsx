import type { CSSProperties, ReactNode } from 'react';
import { t } from '../i18n';
import { useRandomPick } from '../lib/useRandomPick';
import Avatar from './Avatar';
import Tap from './Tap';

interface Seat {
  id: string;
  name: string;
  color: string;
  photo?: string;
}

/** What a chip shows instead of "Starts" in a game with teams (5000): its team, and what a tap does. */
export interface TeamChip {
  color: string;
  label: string;
  onTap: () => void;
}

/**
 * "Who starts?" before a game (5000 is the model; Max und Moritz, Pigs alike): everyone as a chip,
 * the one who starts marked, and Pick random under them. A game with teams says per chip what it
 * shows, and what goes under the chips instead of Pick random.
 */
export default function WhoStarts({
  players,
  starterId,
  onPick,
  lead,
  team,
  below,
}: {
  players: Seat[];
  starterId: string | undefined;
  onPick: (id: string) => void;
  /** The line under the title (already translated); left out once the group knows the game. */
  lead?: ReactNode;
  team?: (p: Seat, i: number) => TeamChip | null;
  below?: ReactNode;
}) {
  const { lit, roll } = useRandomPick(players.map((p) => p.id), onPick);
  return (
    <>
      <div className="bd-head">
        <h2 className="bd-title">{t('Who starts?')}</h2>
        {lead && <p className="lead">{lead}</p>}
      </div>
      <div className="pick-grid">
        {players.map((p, i) => {
          const tm = team?.(p, i) ?? null;
          const on = !tm && p.id === (lit?.id ?? starterId);
          return (
            <Tap
              key={p.id}
              className={`pick-chip${tm ? ' teamed' : on ? ' selected' : ''}${on && lit?.landed ? ' landed' : ''}`}
              style={{ '--chip': tm ? tm.color : p.color } as CSSProperties}
              disabled={!tm && !!lit}
              onClick={() => (tm ? tm.onTap() : onPick(p.id))}
            >
              <span className="pick-chip-avatar">
                <Avatar name={p.name} color={p.color} photo={p.photo} />
              </span>
              <span className="pick-chip-name">{p.name}</span>
              {tm ? <span className="pick-chip-badge">{tm.label}</span> : on && <span className="pick-chip-badge">{t('Starts')}</span>}
            </Tap>
          );
        })}
      </div>
      {below === undefined ? (
        <button type="button" className="text-btn random-btn" disabled={!!lit} onClick={roll}>
          {t('Pick random')}
        </button>
      ) : (
        below
      )}
    </>
  );
}
