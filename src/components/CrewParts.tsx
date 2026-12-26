import { useMemo, useState, type CSSProperties } from 'react';
import { findGame } from '../games/registry';
import { GameGlyph } from '../home/AppIcon';
import { t } from '../i18n';
import { buzz, sfx } from '../lib/fx';
import { loadPeople } from '../lib/people';
import { crewKey, loadCrewStats, loadStats, summary } from '../lib/stats';
import { useProfile } from '../net/profile';
import { COLOR_NAMES, PLAYER_COLORS, useApp, type CrewProfile, type Player } from '../state/AppState';
import Avatar from './Avatar';
import BigButton from './BigButton';
import Sheet from './Sheet';

/* What the crew window (CrewSheet) and the players' screen (screens/Players.tsx) both have. */

/** Everyone met in a room, this phone's owner first: one tap puts them in the crew, photo and all. */
export function useRoomPeople() {
  const { players } = useApp();
  const { profile } = useProfile();
  const [people] = useState(loadPeople);
  return useMemo(() => {
    const me: CrewProfile[] = profile.name.trim()
      ? [{ personId: profile.clientId, name: profile.name.trim(), avatar: profile.avatar, color: profile.color, photo: profile.photo }]
      : [];
    const all = [...me, ...people.map((p) => ({ personId: p.id, name: p.name, avatar: p.avatar, color: p.color, photo: p.photo }))];
    return { all, free: all.filter((pr) => !players.some((p) => p.personId === pr.personId)), me: profile.clientId };
  }, [profile, people, players]);
}

/** One of them, to add. */
export function PersonChip({ person, mine, onAdd }: { person: CrewProfile; mine: boolean; onAdd: () => void }) {
  return (
    <button
      type="button"
      className="chip person-chip"
      style={{ '--chip': person.color } as CSSProperties}
      onClick={() => {
        sfx.pop();
        buzz();
        onAdd();
      }}
    >
      <span className="person-chip-avatar">
        <Avatar name={person.name} color={person.color} photo={person.photo} />
      </span>
      {mine ? t('{name} (you)', { name: person.name }) : person.name}
      <span className="person-chip-plus" aria-hidden>
        +
      </span>
    </button>
  );
}

/** How much someone has played here, and what most (nothing before their first game). */
export function CrewStats({ player }: { player: Player }) {
  const { profile } = useProfile();
  const [stats] = useState(() => ({ crew: loadCrewStats(), mine: loadStats().played }));
  const { total, favourite } = summary(player.personId === profile.clientId ? stats.mine : (stats.crew[crewKey(player)]?.played ?? {}));
  const fav = favourite ? findGame(favourite) : undefined;
  if (!total) return null;
  return (
    <span className="player-stats">
      {total === 1 ? t('1 game played') : t('{n} games played', { n: total })}
      {fav && (
        <>
          {', '}
          <GameGlyph game={fav} /> {t(fav.name)}
        </>
      )}
    </span>
  );
}

/** A player's colour, picked from all of them; only taken once it is confirmed. */
export function ColourSheet({ player, onClose }: { player: Player | null; onClose: () => void }) {
  const { players, updatePlayer } = useApp();
  const [chosen, setChosen] = useState<string | null>(null);
  const [of, setOf] = useState(player);
  // Opened for someone: their colour is the marked one.
  if (of !== player) {
    setOf(player);
    setChosen(null);
  }
  const mark = chosen ?? player?.color;
  return (
    <Sheet
      open={!!player}
      onClose={onClose}
      title={player ? t('Pick a colour for {name}', { name: player.name }) : ''}
      closeLabel={t('Cancel')}
      action={
        <BigButton
          disabled={!player || mark === player.color}
          onClick={() => {
            if (!player || !mark) return;
            sfx.pop();
            buzz();
            updatePlayer(player.id, { color: mark });
            onClose();
          }}
        >
          {t('Choose')}
        </BigButton>
      }
    >
      <div className="avatar-grid" role="radiogroup" aria-label={t('Colour')}>
        {PLAYER_COLORS.map((c) => {
          const mine = c === mark;
          // Someone else has it already (still free to pick: it's just a hint).
          const used = !mine && players.some((o) => o.id !== player?.id && o.color === c);
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={mine}
              aria-label={t(COLOR_NAMES[c] ?? c)}
              className={`avatar-choice${mine ? ' on' : ''}${used ? ' used' : ''}`}
              style={{ '--chip': c } as CSSProperties}
              onClick={() => {
                sfx.tick();
                buzz(6);
                setChosen(c);
              }}
            >
              {player && <Avatar name={player.name} color={c} />}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
