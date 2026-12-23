import { useState, type CSSProperties, type ReactNode } from 'react';
import { t } from '../i18n';
import { fairIndex } from '../lib/random';
import { useRandomPick } from '../lib/useRandomPick';
import type { Player } from '../state/AppState';
import Avatar from './Avatar';
import Tap from './Tap';

/**
 * The two players of a duel, picked from a longer crew (the chips of Who starts; Trash picks the same way).
 * `random`: Pick random under them, for a duel in which nobody starts (the others have it under Who starts).
 */
export default function PickTwo({ players, picked, onChange, lead, random }: { players: Player[]; picked: string[]; onChange: (ids: string[]) => void; lead?: ReactNode; random?: boolean }) {
  const ids = players.map((p) => p.id);
  // Two lights run round the chips, always this far apart, and land on the two.
  const [apart, setApart] = useState(1);
  const beside = (id: string, by: number) => ids[(ids.indexOf(id) + by) % ids.length];
  const { lit, roll } = useRandomPick(ids, (id) => {
    const by = 1 + fairIndex(ids.length - 1);
    setApart(by);
    onChange([id, beside(id, by)]);
  });
  const marked = lit ? [lit.id, beside(lit.id, apart)] : picked;
  return (
    <>
      <div className="bd-head">
        <h2 className="bd-title">{t('Who plays?')}</h2>
        {lead && <p className="lead">{lead}</p>}
      </div>
      <div className="pick-grid">
        {players.map((p) => {
          const on = marked.includes(p.id);
          return (
            <Tap
              key={p.id}
              className={`pick-chip${on ? ' selected' : ''}${on && lit?.landed ? ' landed' : ''}`}
              style={{ '--chip': p.color } as CSSProperties}
              disabled={!!lit}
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
      {random && players.length > 2 && (
        <button type="button" className="text-btn random-btn" disabled={!!lit} onClick={roll}>
          {t('Pick random')}
        </button>
      )}
    </>
  );
}

/** The picked players, in the order they were picked; a crew of two needs no picking (and shows no picker). */
export const pickedOf = (players: Player[], ids: string[]) =>
  players.length === 2 ? players : ids.map((id) => players.find((p) => p.id === id)).filter((p): p is Player => !!p);
