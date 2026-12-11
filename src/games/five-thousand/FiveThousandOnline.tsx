import { useMemo, useState, type CSSProperties, type SetStateAction } from 'react';
import BigButton from '../../components/BigButton';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { useShared } from '../../net/shared';
import { useApp, type Player } from '../../state/AppState';
import { FiveThousandTable } from './FiveThousand';
import { type Game } from './logic';
import { checkedGame, roomGame, roomRulesOf } from './premium';
import { fmt, useFkSetup } from './Setup';
import { outdated, ROOM_CAPS } from '../../net/protocol';
import { OldPhones } from '../../premium/RulesBits';
import { unlocked } from '../../premium/catalog';
import { getEntitlements } from '../../premium/store';

const CAP = ROOM_CAPS['five-thousand'];
import Avatar from '../../components/Avatar';
import { usePhotoOf } from '../../net/photos';
import { useCrewButton } from '../../lib/turn';

interface Shared {
  g: Game | null;
  /** The dice the player whose turn it is has picked, so the others see it too. */
  picked: number[];
  /** Who plays, in turn order. */
  seats: Player[];
}

/** 5000 with every player on their own phone: one table, everyone sees every roll. */
export default function FiveThousandOnline() {
  const photoOf = usePhotoOf();
  // Rules and teams are the host's: a guest's move can't change them, and a phone without this
  // version can't play a game that has them (it would play to other numbers).
  const { state, set, room, isHost, myId } = useShared<Shared>('fk', { g: null, picked: [], seats: [] }, roomRulesOf, CAP);
  const known = useApp().knows('five-thousand');
  // Everyone in the room: a phone that's locked for a moment still plays.
  const people = room.members;
  // Premium: the same setup as on one phone (the host's; checked again at the deal).
  const setup = useFkSetup(people);
  // Rules and teams from the host checked again (damaged teams: back to the lobby).
  const g = useMemo(() => state.g && checkedGame(state.g, state.seats.length), [state.g, state.seats.length]);
  const [starterId, setStarterId] = useState<string | null>(null);
  useCrewButton((!state.g || state.seats.length < 2) && isHost ? 'room' : null);
  const old = outdated(people, CAP).length > 0;

  /* ---------- Lobby ---------- */
  if (!g || state.seats.length < 2) {
    if (!isHost) {
      const host = room.members.find((m) => m.host);
      return (
        <div className="bd">
          <div className="connecting">
            <div className="connecting-emoji">🎲</div>
            <h2 className="bd-title">{t('5000')}</h2>
            <p className="lead">{host ? t('Waiting for {name} to start the game…', { name: host.name }) : t('Waiting for the host to start a game…')}</p>
          </div>
        </div>
      );
    }
    const seats = people.map((m) => ({ id: m.id, name: m.name, avatar: m.avatar, color: m.color }));
    const starter = seats.find((p) => p.id === starterId) ?? seats[0];
    return (
      <div className="bd">
        <div className="bd-head">
          <h2 className="bd-title">{t('Who starts?')}</h2>
          {!known && <p className="lead">{t('Everyone rolls on their own phone, the others watch. First to exactly {n} wins.', { n: fmt(old ? 5000 : setup.target) })}</p>}
        </div>
        <div className="pick-grid">
          {seats.map((p) => (
            <Tap
              key={p.id}
              className={`pick-chip${p.id === starter?.id ? ' selected' : ''}`}
              style={{ '--chip': p.color } as CSSProperties}
              onClick={() => setStarterId(p.id)}
            >
              <span className="pick-chip-avatar"><Avatar name={p.name} color={p.color} photo={photoOf(p.id)} /></span>
              <span className="pick-chip-name">{p.name}</span>
              {p.id === starter?.id && <span className="pick-chip-badge">{t('Starts')}</span>}
            </Tap>
          ))}
        </div>
        {setup.view}
        {/* Said before the deal: with an older app in the room, the classic rules are played. */}
        <OldPhones members={people} cap={CAP} custom={setup.custom} />
        <div className="sticky-action">
          <BigButton
            size="xl"
            disabled={seats.length < 2}
            onClick={() =>
              // Premium and the room checked now (an older app in the room: the classic game).
              set({ g: roomGame(seats.length, Math.max(0, seats.indexOf(starter)), setup, (id) => unlocked(id, getEntitlements()), outdated(room.members, CAP).length > 0), picked: [], seats })
            }
          >
            {seats.length < 2 ? t('Waiting for players…') : t('Let’s go')}
          </BigButton>
        </div>
      </div>
    );
  }

  const seat = state.seats.findIndex((s) => s.id === myId);
  return (
    <FiveThousandTable
      g={g}
      setG={(g) => set((s) => ({ ...s, g }))}
      picked={state.picked}
      setPicked={(next: SetStateAction<number[]>) =>
        set((s) => {
          const picked = typeof next === 'function' ? next(s.picked) : next;
          return picked.length || s.picked.length ? { ...s, picked } : s;
        })
      }
      players={state.seats}
      me={seat >= 0 ? seat : null}
      known={known}
      onAgain={isHost ? () => set((s) => ({ ...s, g: null, picked: [] })) : undefined}
    />
  );
}
