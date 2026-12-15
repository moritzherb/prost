import { useMemo, useState, type CSSProperties } from 'react';
import BigButton from '../../components/BigButton';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { pick } from '../../lib/random';
import { BLANK, blank, canSeal, useTable, type TableGame } from '../../net/table';
import { useApp, type Player } from '../../state/AppState';
import { applyMove, type Game, type Move, type Who } from './logic';
import { startMatch, TrashTable } from './Trash';
import DealerPick from './DealerPick';
import RulesPanel, { cleanSetup } from './RulesPanel';
import { OldApps, OldPhones, useMay, useStored } from '../../premium/RulesBits';
import { allowedTrash, cleanTrash, isClassic } from './premium';
import { ROOM_CAPS } from '../../net/protocol';
const CAP = ROOM_CAPS.trash;
import Avatar from '../../components/Avatar';
import { useCrewButton } from '../../lib/turn';

interface Shared {
  g: Game | null;
  /** The two who play, in seat order (seat 0, seat 1). */
  seats: Player[];
}

/** Rules from another phone or storage, checked again (a damaged one can't break the game). */
const checked = (g: Game): Game => (g.rules ? { ...g, rules: cleanTrash(g.rules) } : g);

/**
 * The game on the host. Face-down cards are face down for everyone (their owner too) and the stock is
 * only a count: no phone is sent a card nobody may see yet. Moves only from the player on turn.
 */
export const TABLE: TableGame<Shared, Move> = {
  initial: { g: null, seats: [] },
  move: (s, m, from) => {
    const me = s.seats.findIndex((x) => x.id === from);
    if (!s.g || me < 0) return null;
    const g = checked(s.g);
    // Between rounds either player deals the next one; otherwise only the one on turn moves.
    if (m?.k === 'next' ? g.phase !== 'round-over' : me !== g.turn) return null;
    const next = applyMove(g, m);
    return next === g ? null : { ...s, g: next };
  },
  mask: (s) =>
    s.g ? { ...s, g: { ...s.g, stock: blank(s.g.stock), sides: s.g.sides.map((side) => side.map((x) => (x.up ? x : { ...x, card: BLANK }))) as Game['sides'] } } : s,
};

/** Trash on two phones: the same table, each player sees their own side at the bottom. */
export default function TrashOnline() {
  const { state, set, move, room, isHost, myId } = useTable('tr', TABLE);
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
    // Only phones the game can reach sealed play (an older app watches).
    const able = people.filter(canSeal);
    const chosen = (picked.length ? picked : able.slice(0, 2).map((m) => m.id)).filter((id) => able.some((m) => m.id === id));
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
                  className={`pick-chip${chosen.includes(m.id) ? ' selected' : ''}${m.online && canSeal(m) ? '' : ' offline'}`}
                  style={{ '--chip': m.color } as CSSProperties}
                  onClick={() => canSeal(m) && toggle(m.id)}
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
            <DealerPick two={seats} dealer={dealer} onPick={setDealer} />
          </>
        )}
        <RulesPanel setup={setup} onChange={setSetup} />
        <OldApps members={people} />
        <OldPhones members={room.members} cap={CAP} custom={!isClassic(allowedTrash(setup.rules, may))} />
        <div className="sticky-action">
          <BigButton
            size="xl"
            disabled={seats.length < 2}
            onClick={() => {
              set({ g: startMatch(setup.rules, dealer, room.members), seats });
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
      move={move}
      two={state.seats}
      me={seat >= 0 ? (seat as Who) : null}
      known={known}
      onAgain={isHost ? () => set((s) => ({ ...s, g: null })) : undefined}
    />
  );
}
