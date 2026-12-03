import { useMemo, useState, type CSSProperties } from 'react';
import BigButton from '../../components/BigButton';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { pick } from '../../lib/random';
import { useShared } from '../../net/shared';
import { useApp, type Player } from '../../state/AppState';
import type { Game, Who } from './logic';
import { nextMatch, startMatch, TrashTable } from './Trash';
import RulesPanel, { cleanSetup } from './RulesPanel';
import { OldPhones, useMay, useStored } from '../../premium/RulesBits';
import { allowedTrash, cleanTrash, isClassic } from './premium';
import { cleanTour, type Tour } from '../../premium/tournament';
import { ROOM_CAPS } from '../../net/protocol';
const CAP = ROOM_CAPS.trash;
import Avatar from '../../components/Avatar';
import { useCrewButton } from '../../lib/turn';

interface Shared {
  g: Game | null;
  /** The two who play, in seat order (seat 0, seat 1). */
  seats: Player[];
  /** Premium: a tournament over several matches (the wins before the match in play). */
  tour?: Tour;
}

/** The rules a guest's move must leave as they are (the host checks, net/shared.ts). */
const rulesInPlay = (s: Shared) => s.g?.rules ?? null;
/** Rules from another phone or storage, checked again (a damaged one can't break the game). */
const checked = (g: Game): Game => (g.rules ? { ...g, rules: cleanTrash(g.rules) } : g);

/** Trash on two phones: the same table, each player sees their own side at the bottom. */
export default function TrashOnline() {
  const { state, set, room, isHost, myId } = useShared<Shared>('tr', { g: null, seats: [] }, rulesInPlay, CAP);
  const [setup, setSetup] = useStored('trash:setup', cleanSetup);
  // Once per new state (a fresh object every render would re-run the table's effects).
  const game = useMemo(() => state.g && checked(state.g), [state.g]);
  const may = useMay();
  const known = useApp().knows('trash');
  // Everyone in the room: a phone that's locked for a moment still plays.
  const people = room.members;
  const [picked, setPicked] = useState<string[]>([]);
  const [dealer, setDealer] = useState<Who>(() => pick([0, 1] as Who[]));
  useCrewButton((!state.g || state.seats.length < 2) && isHost ? 'room' : null);

  /* ---------- Lobby ---------- */
  if (!state.g || state.seats.length < 2) {
    if (!isHost) {
      const host = room.members.find((m) => m.host);
      return (
        <div className="bd">
          <div className="connecting">
            <div className="connecting-emoji">🗑️</div>
            <h2 className="bd-title">{t('Trash')}</h2>
            <p className="lead">{host ? t('Waiting for {name} to deal…', { name: host.name }) : t('Waiting for the host to deal…')}</p>
          </div>
        </div>
      );
    }
    // Two play; whoever else is in the room watches. Default: the first two phones.
    const chosen = (picked.length ? picked : people.slice(0, 2).map((m) => m.id)).filter((id) => people.some((m) => m.id === id));
    const toggle = (id: string) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id].slice(-2));
    const seats = chosen.map((id) => people.find((m) => m.id === id)!).map((m) => ({ id: m.id, name: m.name, avatar: m.avatar, color: m.color }));
    return (
      <div className="bd">
        <div className="bd-head">
          <span className="kicker">{t('A duel for two')}</span>
          <h2 className="bd-title big">{t('Trash')}</h2>
          {!known && <p className="lead">{t('Each player on their own phone. Turn your cards over first.')}</p>}
        </div>
        {people.length > 2 && (
          <>
            <h3 className="section-title">{t('Who plays?')}</h3>
            <div className="pick-grid">
              {people.map((m) => (
                <Tap
                  key={m.id}
                  className={`pick-chip${chosen.includes(m.id) ? ' selected' : ''}${m.online ? '' : ' offline'}`}
                  style={{ '--chip': m.color } as CSSProperties}
                  onClick={() => toggle(m.id)}
                >
                  <span className="pick-chip-avatar"><Avatar name={m.name} color={m.color} photo={m.photo} /></span>
                  <span className="pick-chip-name">{m.name}</span>
                </Tap>
              ))}
            </div>
            {!known && <p className="fine-print">{t('Everyone else watches the table.')}</p>}
          </>
        )}
        {seats.length === 2 && (
          <>
            <h3 className="section-title">{t('Who deals first?')}</h3>
            <div className="seg two">
              {seats.map((p, i) => (
                <button key={p.id} type="button" className={`seg-btn${dealer === i ? ' active' : ''}`} onClick={() => setDealer(i as Who)}>
                  <span className="seg-main">{p.name}</span>
                  <span className="seg-sub">{dealer === i ? 'Dealer' : t('starts')}</span>
                </button>
              ))}
            </div>
          </>
        )}
        <RulesPanel setup={setup} onChange={setSetup} />
        <OldPhones members={room.members} cap={CAP} custom={!isClassic(allowedTrash(setup.rules, may))} />
        <div className="sticky-action">
          <BigButton
            size="xl"
            disabled={seats.length < 2}
            onClick={() => {
              const m = startMatch(setup.rules, setup.tour, dealer, room.members);
              set({ g: m.g, seats, ...(m.tour ? { tour: m.tour } : {}) });
            }}
          >
            {people.length < 2 ? t('Waiting for players…') : seats.length < 2 ? t('Pick two players') : t('Deal the cards')}
          </BigButton>
        </div>
      </div>
    );
  }

  const seat = state.seats.findIndex((s) => s.id === myId);
  return (
    <TrashTable
      g={game ?? state.g}
      setG={(g) => set((s) => ({ ...s, g: checked(g) }))}
      two={state.seats}
      me={seat >= 0 ? (seat as Who) : null}
      known={known}
      onAgain={isHost ? () => set((s) => ({ ...s, g: null, tour: undefined })) : undefined}
      tour={state.tour ? (cleanTour(state.tour, 2) ?? undefined) : undefined}
      onNextMatch={
        isHost
          ? () =>
              set((s) => {
                const m = s.g ? nextMatch(s.g, s.tour ? cleanTour(s.tour, 2) : null, room.members) : { g: null, tour: null };
                return { ...s, g: m.g, tour: m.tour ?? undefined };
              })
          : undefined
      }
    />
  );
}
