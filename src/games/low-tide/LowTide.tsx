import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import Alert from '../../components/Alert';
import Avatar from '../../components/Avatar';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import BigButton from '../../components/BigButton';
import { t } from '../../i18n';
import { flyIn, reducedMotion } from '../../lib/cardFly';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { useResetButton, useYourTurn } from '../../lib/turn';
import { fitCards, useBox } from '../../lib/useBox';
import { useApp } from '../../state/AppState';
import type { GameProps } from '../types';
import { applyMove, COLS, newGame, nextRound, points, ROWS, winners, type Beach, type Game, type Move } from './logic';
import TideCard, { num, wave } from './TideCard';
import './LowTide.css';

/** One phone: the player who just moved sees what came of it before the next one's cards come up. */
const PASS_MS = 900;
/** The same after a wave: it runs out first (LowTide.css). */
const WAVE_MS = 1350;
/** The last cards have turned: a moment to look at them before the count. */
const COUNT_MS = 1900;

export default function LowTide({ players, exit }: GameProps) {
  const [g, setG] = useState(() => newGame(players.length));
  // Counts the games: a new one shows its first player at once.
  const [game, setGame] = useState(0);
  const [asking, setAsking] = useState(false);
  const anew = () => {
    setG(newGame(players.length));
    setGame((n) => n + 1);
  };
  useResetButton(g.n > 0 && g.phase !== 'game-over' ? () => setAsking(true) : null);
  return (
    <>
      <TideTable key={game} g={g} seats={players} move={(m, who) => setG((cur) => applyMove(cur, m, who))} onNext={() => setG(nextRound)} onAgain={anew} exit={exit} />
      {asking && (
        <Alert
          title={t('Start over?')}
          text={t('The cards are dealt again.')}
          action={t('Start over')}
          onConfirm={() => {
            setAsking(false);
            anew();
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
}

interface Seat {
  id: string;
  name: string;
  color: string;
  photo?: string;
}

/**
 * The table. On one phone (`me` left out) the big cards are those of whoever is on. In a room each
 * phone shows its own at the bottom (`me`, null for a phone that only watches).
 */
export function TideTable({ g, seats, me, move, onNext, onAgain, exit }: {
  g: Game;
  seats: Seat[];
  me?: number | null;
  /** A move for seat `who` (in a room: sent to the host, which makes it for this phone's own seat). */
  move: (m: Move, who: number) => void;
  /** The next round and a new game; left out on phones that can't start one. */
  onNext?: () => void;
  onAgain?: () => void;
  exit?: () => void;
}) {
  const over = g.phase === 'round-over' || g.phase === 'game-over';
  const [shown, setShown] = useState(g.turn);
  const [counted, setCounted] = useState(over);
  // A new round: straight to it, on every phone.
  if (counted && !over) {
    setCounted(false);
    setShown(g.turn);
  }
  useEffect(() => {
    if (over ? counted : shown === g.turn) return;
    const id = window.setTimeout(() => (over ? setCounted(true) : setShown(g.turn)), over ? COUNT_MS : g.did?.gone ? WAVE_MS : PASS_MS);
    return () => window.clearTimeout(id);
  }, [over, counted, shown, g.turn, g.did]);

  const known = useApp().knows('low-tide');
  const big = me ?? shown;
  const local = me === undefined;
  // In a room everyone turns their two at the same time; after that, and on one phone, it goes round.
  const peeking = g.phase === 'peek';
  const mine = !over && (peeking && me != null ? g.beaches[me].filter((s) => s?.up).length < 2 : big === g.turn) && me !== null;
  useYourTurn(!local && mine);

  const table = useRef<HTMLDivElement>(null);
  useMoves(table, g);
  const won = g.phase === 'game-over' ? winners(g) : null;
  const lost = won != null && me != null && !won.includes(me);
  useEffect(() => {
    if (!counted || !won) return;
    if (lost) sfx.boo();
    else celebrate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the count shows
  }, [counted]);

  if (counted) return <Count g={g} seats={seats} me={me ?? null} won={won} onNext={onNext} onAgain={onAgain} exit={exit} />;

  const play = (m: Move) => {
    if (!mine) return;
    buzz(10);
    move(m, big);
  };
  // Always in the same places: on one phone only the player on and the one before change theirs.
  const others = seats.map((_, i) => ((me ?? 0) + i) % seats.length).filter((i) => i !== big);
  const can = mine ? g.phase : null;
  // Stock and pile are everyone's: the next player's tap counts while the last one's cards still show.
  const next = local && !over && !mine;
  const from = next ? g.phase : can;
  const take = (m: Move) => {
    if (!next) return play(m);
    setShown(g.turn);
    buzz(10);
    move(m, g.turn);
  };
  // What to do now, in few words. Whose turn it is shows in the light round their cards.
  const hint =
    can === 'peek'
      ? t('Turn over two cards')
      : can === 'draw'
        ? t('Take a card')
        : can === 'turn'
          ? t('Turn over a card')
          : can === 'place' && (g.taken ? t('Swap a card') : t('Swap or discard'));
  const say = can === 'draw' && g.closer != null ? t('Last turn') : can === 'draw' && !local ? t('Your turn') : !known && hint;
  const top = g.pile.at(-1);

  return (
    <div className={`lt fill${can === 'turn' ? ' turning' : ''}`} ref={table}>
      {/* On one phone the last move is seen on the big cards, not again on the small ones. */}
      <Others g={local && !over ? { ...g, did: null } : g} seats={seats} who={others} />

      <div className="lt-middle">
        <button type="button" data-lt="stock" className={`lt-card lt-back lt-stock${can === 'draw' ? ' can' : ''}`} disabled={from !== 'draw'} onClick={() => take({ k: 'draw' })} aria-label={t('Draw a card')}>
          <span className="lt-left">{g.stock.length}</span>
        </button>
        <span data-lt="hand" className="lt-hand">
          {g.hand != null && (
            <span key={g.n} className="lt-card lt-held" role="img" aria-label={t('In hand: {n}', { n: g.hand })}>
              <TideCard n={g.hand} />
            </span>
          )}
        </span>
        <button
          type="button"
          data-lt="pile"
          className={`lt-card lt-pile${can === 'draw' || (can === 'place' && !g.taken) ? ' can' : ''}`}
          disabled={!(from === 'draw' || (from === 'place' && !g.taken))}
          onClick={() => take(from === 'draw' ? { k: 'take' } : { k: 'toss' })}
          aria-label={can === 'place' ? t('Put it on the pile') : top == null ? t('The pile is empty') : t('Take the {n} from the pile', { n: top })}
        >
          {top != null && (
            <span key={g.pile.length} className="lt-card">
              <TideCard n={top} />
            </span>
          )}
        </button>
      </div>
      <p className="lt-status" aria-live="polite">
        {say ? (
          <span key="say" className="cc-status mine">
            {say}
          </span>
        ) : peeking && !local ? (
          t('Waiting for the others…')
        ) : (
          !over && !mine && <span className="sr-only">{t('{name}’s turn', { name: seats[g.turn].name })}</span>
        )}
      </p>

      <Board
        key={local ? `big${big}` : 'big'}
        g={g}
        who={big}
        seat={seats[big]}
        name={big === me ? t('You') : seats[big].name}
        on={!over && (peeking ? mine : big === g.turn)}
        onSpot={can === 'peek' || can === 'turn' ? (at) => play({ k: 'turn', at }) : can === 'place' ? (at) => play({ k: 'swap', at }) : undefined}
        only={can === 'peek' || can === 'turn'}
      />
    </div>
  );
}

/**
 * The last move, seen on every phone: a card flies from where it lay to where it goes, one turned over
 * runs dry from the top, and a column washed away goes under a wave (LowTide.css).
 */
function useMoves(table: RefObject<HTMLDivElement | null>, g: Game) {
  const before = useRef(g);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = g;
    const { did } = g;
    if (!did || g.n === was.n) return;
    const at = (place: string) => table.current?.querySelector<HTMLElement>(`[data-lt="${place}"]`);
    const fly = (to: string, from: string) => {
      const el = at(to)?.querySelector<HTMLElement>('.lt-card') ?? at(to);
      const start = at(from)?.getBoundingClientRect();
      if (el && start) flyIn(el, start, 320);
    };
    const spot = `${did.who}:${did.at}`;
    if (did.k === 'draw') fly('hand', 'stock');
    if (did.k === 'take') fly('hand', 'pile');
    if (did.k === 'toss') fly('pile', 'hand');
    if (did.k === 'swap') {
      fly(spot, 'hand');
      if (!did.gone) fly('pile', spot);
    }
    if (did.gone) sfx.open();
    else if (did.k === 'swap' || did.k === 'toss') sfx.pop();
    else sfx.tick();
    if (reducedMotion()) return;
    g.beaches.forEach((b, who) =>
      b.forEach((s, i) => {
        if (!s?.up || was.beaches[who]?.[i]?.up !== false || (did.k === 'swap' && spot === `${who}:${i}`)) return;
        // The last cards of a round turn one after the other, column by column.
        at(`${who}:${i}`)?.querySelector('.lt-face')?.animate?.([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0)' }], { duration: 280, delay: g.scored ? 350 + (i % COLS) * 90 : 0, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' });
      }),
    );
  }, [g, table]);
}

/** Everyone else's cards, small, in the order they come on. */
function Others({ g, seats, who }: { g: Game; seats: Seat[]; who: number[] }) {
  const [ref, box] = useBox<HTMLDivElement>();
  const per = who.length <= 4 ? who.length : Math.ceil(who.length / 2);
  const rows = Math.ceil(who.length / per);
  const cw = fitCards({ w: Math.floor((box.w - (per - 1) * 8) / per) - 12, h: Math.floor((box.h - (rows - 1) * 8) / rows) - 34 }, COLS, ROWS, 3, 3, 46, 9);
  return (
    <div className="lt-others" ref={ref} style={{ '--per': per, '--rows': rows, '--cw': `${cw}px` } as CSSProperties}>
      {who.map((i) => (
        <Mini key={seats[i].id} g={g} who={i} seat={seats[i]} on={g.turn === i && g.phase !== 'peek' && !g.scored}>
          {num(points(g.beaches[i]))}
        </Mini>
      ))}
    </div>
  );
}

/** One player's cards, small, with their name and what `children` says beside it. */
function Mini({ g, who, seat, on, children }: { g: Game; who: number; seat: Seat; on?: boolean; children: ReactNode }) {
  return (
    <div className={`lt-board lt-mini${on ? ' on' : ''}`}>
      <span className="lt-head">
        <span className="lt-name">{seat.name}</span>
        <span className="lt-sum">{children}</span>
      </span>
      <Spots g={g} who={who} name={seat.name} />
    </div>
  );
}

/** The big cards: this phone's own, or in one-phone play those of whoever is on. */
function Board({ g, who, seat, name, on, onSpot, only }: { g: Game; who: number; seat: Seat; name: string; on: boolean; onSpot?: (at: number) => void; only: boolean }) {
  const [ref, box] = useBox<HTMLDivElement>();
  return (
    <div className={`lt-board lt-big${on ? ' on' : ''}`} style={{ '--cw': `${fitCards(box, COLS, ROWS, 8, 8, 104)}px` } as CSSProperties}>
      <span className="lt-head">
        <span className="bd-avatar xs">
          <Avatar name={seat.name} color={seat.color} photo={seat.photo} />
        </span>
        <span className="lt-name">{name}</span>
        <span className="lt-sum">{num(points(g.beaches[who]))}</span>
      </span>
      <div className="lt-room" ref={ref}>
        <Spots g={g} who={who} name={name} onSpot={onSpot} only={only} />
      </div>
    </div>
  );
}

/** Twelve places in three rows. `only`: only a face-down card can be tapped. */
function Spots({ g, who, name, onSpot, only }: { g: Game; who: number; name: string; onSpot?: (at: number) => void; only?: boolean }) {
  const beach: Beach = g.beaches[who];
  const gone = g.did?.gone?.filter((x) => x.who === who) ?? [];
  return (
    <div className="lt-spots" role="group" aria-label={t('{name}: {n} points in the open', { name, n: points(beach) })}>
      {beach.map((s, at) => {
        const label = s?.up ? t('Card {i}: {n}', { i: at + 1, n: s.n }) : t('Card {i}, face down', { i: at + 1 });
        const face = s?.up && <TideCard n={s.n} />;
        const place = { 'data-lt': `${who}:${at}`, 'data-up': s?.up || undefined };
        if (!s) {
          const was = gone.find((x) => x.col === at % COLS);
          return (
            <span key={at} className="lt-spot">
              {was && (
                <span className="lt-card lt-sunk">
                  <TideCard n={was.n} />
                </span>
              )}
            </span>
          );
        }
        const cls = `lt-spot lt-card${s.up ? '' : ' lt-back'}`;
        return onSpot && !(only && s.up) ? (
          <button key={at} type="button" {...place} className={`${cls} can`} onClick={() => onSpot(at)} aria-label={label}>
            {face}
          </button>
        ) : (
          <span key={at} {...place} className={cls} role="img" aria-label={label}>
            {face}
          </span>
        );
      })}
      {gone.map((x) => (
        <span key={`${g.n}${x.col}`} className="lt-wave" style={{ '--col': x.col } as CSSProperties} aria-hidden="true">
          <span>
            <svg viewBox="0 0 50 200" preserveAspectRatio="none">
              <path d={wave(4, 200)} fill="#fff" />
              <path d={wave(10, 200)} fill="#4fb3c8" />
            </svg>
          </span>
        </span>
      ))}
    </div>
  );
}

/** A round is over: everyone's cards, what they add up to and the points so far. At the end, by rank. */
function Count({ g, seats, me, won, onNext, onAgain, exit }: { g: Game; seats: Seat[]; me: number | null; won: number[] | null; onNext?: () => void; onAgain?: () => void; exit?: () => void }) {
  const [ref, box] = useBox<HTMLDivElement>();
  const per = seats.length <= 2 ? 1 : 2;
  const rows = Math.ceil(seats.length / per);
  const cw = fitCards({ w: Math.floor((box.w - (per - 1) * 8) / per) - 16, h: won ? 170 : Math.floor((box.h - (rows - 1) * 8) / rows) - 48 }, COLS, ROWS, 3, 3, 62, 9);
  const order = seats.map((_, i) => i);
  if (won) order.sort((a, b) => g.totals[a] - g.totals[b]);
  const doubled = g.scored!.doubled;
  const names = won?.map((i) => (i === me ? t('You') : seats[i].name)) ?? [];
  return (
    <div className={`lt lt-over${won ? '' : ' fill'}`}>
      <div className="bd-head center">
        <h2 className="bd-title big">
          {!won
            ? t('Round {n}', { n: g.round })
            : won.length > 1
              ? t('{names} win', { names: names.join(' & ') })
              : won[0] === me
                ? t('You win')
                : t('{name} wins', { name: names[0] })}
        </h2>
      </div>
      <div className="lt-count" ref={ref} style={{ '--per': per, '--rows': rows, '--cw': `${cw}px` } as CSSProperties}>
        {order.map((i) => (
          <Mini key={seats[i].id} g={{ ...g, did: null }} who={i} seat={seats[i]} on={won?.includes(i)}>
            {i === g.closer && doubled && <span className="lt-double" role="img" aria-label={t('Doubled')}>×2</span>}
            {(g.scored!.points[i] < 0 ? '' : '+') + num(g.scored!.points[i])}
            <b aria-label={t('{n} points in all', { n: g.totals[i] })}>{num(g.totals[i])}</b>
          </Mini>
        ))}
      </div>
      {won ? (
        <>
          <Finished game="low-tide" end winner={won.length === 1 ? seats[won[0]].id : null} />
          <EndActions again={onAgain} exit={exit} />
        </>
      ) : (
        <div className="sticky-action">{onNext ? <BigButton size="xl" onClick={onNext}>{t('Next round')}</BigButton> : <p className="lead center">{t('Waiting for the host…')}</p>}</div>
      )}
    </div>
  );
}
