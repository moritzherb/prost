import type { CSSProperties, ReactNode } from 'react';
import { t } from '../i18n';
import type { Player } from '../state/AppState';
import Avatar from './Avatar';
import Tap from './Tap';

/** The two players of a duel, picked from a longer crew (the chips of Who starts; Trash picks the same way). */
export default function PickTwo({ players, picked, onChange, lead }: { players: Player[]; picked: string[]; onChange: (ids: string[]) => void; lead?: ReactNode }) {
  return (
    <>
      <div className="bd-head">
        <h2 className="bd-title">{t('Who plays?')}</h2>
        {lead && <p className="lead">{lead}</p>}
      </div>
      <div className="pick-grid">
        {players.map((p) => {
          const on = picked.includes(p.id);
          return (
            <Tap
              key={p.id}
              className={`pick-chip${on ? ' selected' : ''}`}
              style={{ '--chip': p.color } as CSSProperties}
              onClick={() => onChange(on ? picked.filter((x) => x !== p.id) : [...picked, p.id].slice(-2))}
            >
              <span className="pick-chip-avatar">
                <Avatar name={p.name} color={p.color} photo={p.photo} />
              </span>
              <span className="pick-chip-name">{p.name}</span>
              {on && <span className="pick-chip-badge">{t('Plays')}</span>}
            </Tap>
          );
        })}
      </div>
    </>
  );
}

/** The picked players, in the order they were picked; a crew of two needs no picking (and shows no picker). */
export const pickedOf = (players: Player[], ids: string[]) =>
  players.length === 2 ? players : ids.map((id) => players.find((p) => p.id === id)).filter((p): p is Player => !!p);
