import { t } from '../../i18n';
import { useTable, type TableGame } from '../../net/table';
import { useApp } from '../../state/AppState';
import { seatOf, type Seat } from '../hands/seats';
import { Lobby } from '../hands/Table';
import { applyMove, MAX_PLAYERS, MIN_PLAYERS, newGame, nextRound, type Game, type Move } from './logic';
import { TideTable } from './LowTide';

interface Shared {
  g: Game | null;
  seats: Seat[];
}

/**
 * The game on the host phone. A face-down card is face down for everyone, its owner too, and the
 * stock is only a count: neither is ever sent. A move counts only for the seat of the phone it came from.
 */
export const TABLE: TableGame<Shared, Move> = {
  initial: { g: null, seats: [] },
  move: (s, m, from) => {
    const me = seatOf(s.seats, from);
    if (!s.g || me < 0) return null;
    const g = applyMove(s.g, m, me);
    return g === s.g ? null : { ...s, g };
  },
  mask: (s) => s.g ? { ...s, g: { ...s.g, stock: s.g.stock.map(() => 0), beaches: s.g.beaches.map((b) => b.map((x) => (x && !x.up ? { n: 0, up: false } : x))) } } : s,
};

/** Low Tide with every player on their own phone. */
export default function LowTideOnline() {
  const { state, set, move, room, isHost, myId } = useTable('lt', TABLE);
  const known = useApp().knows('low-tide');
  if (!state.g) {
    return (
      <Lobby
        game="low-tide"
        kicker={t('{a} to {b} players', { a: MIN_PLAYERS, b: MAX_PLAYERS })}
        lead={!known && t('Each player on their own phone. Swap wet cards for dry ones; the driest beach wins.')}
        min={MIN_PLAYERS}
        max={MAX_PLAYERS}
        onDeal={(seats) => set({ g: newGame(seats.length), seats })}
      />
    );
  }
  const me = seatOf(state.seats, myId ?? '');
  const seats = state.seats.map((s) => ({ ...s, photo: room.members.find((m) => m.id === s.id)?.photo }));
  return (
    <TideTable
      g={state.g}
      seats={seats}
      me={me < 0 ? null : me}
      move={move}
      onNext={isHost ? () => set((s) => ({ ...s, g: s.g && nextRound(s.g) })) : undefined}
      onAgain={isHost ? () => set((s) => ({ ...s, g: null })) : undefined}
    />
  );
}
