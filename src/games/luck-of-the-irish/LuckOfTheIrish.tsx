import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import GoldCoin, { CoinFace } from '../../components/GoldCoin';
import WhoStarts from '../../components/WhoStarts';
import { t, tx } from '../../i18n';
import { flyIn, reducedMotion } from '../../lib/cardFly';
import { buzz, sfx } from '../../lib/fx';
import { pick } from '../../lib/random';
import { useCrewButton, usePlaying } from '../../lib/turn';
import { useApp, type Player } from '../../state/AppState';
import type { GameProps } from '../types';
import { allOrNothing, cleanPenalty, difficulty, flip, flipCoin, MAX_PENALTY, newGame, nextRound, onTurn, stay, type Game, type Side, type Status } from './logic';
import './LuckOfTheIrish.css';

const SIDE: Record<Side, string> = { heads: tx('Heads'), tails: tx('Tails') };
const STATUS: Record<Status, string> = { waiting: tx('Still to flip'), safe: tx('Safe'), middle: tx('In the middle'), lost: tx('Lost') };
/** How long the coin takes to come down once it's called, or the whole toss for the round (nobody calls it). */
const LAND_MS = 900;
const TOSS_MS = 1500;
/** How long what came of a flip stands there before it's the next one's turn (a tap goes on at once). */
const HOLD_MS = 1500;
/** One turn of the coin in the air. */
const SPIN_MS = 360;

export default function LuckOfTheIrish({ players, exit }: GameProps) {
  const known = useApp().knows('luck-of-the-irish');
  const [starterId, setStarterId] = useState(() => pick(players).id);
  const [penalty, setPenalty] = useState('');
  const [g, setG] = useState<Game | null>(null);
  const [ended, setEnded] = useState(false);
  // The coin: in the air (waiting for the call), coming down, or lying there; and the side it lies on.
  const [coin, setCoin] = useState<Coin>('down');
  const [side, setSide] = useState<Side>('heads');
  const [called, setCalled] = useState<Side | null>(null);
  // What came of a flip that ends a go: shown with that player still in the middle, then it's on to this.
  const [then, setThen] = useState<Game | null>(null);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  usePlaying(!!g);
  useCrewButton(g ? null : 'crew');

  if (!g) {
    return (
      <div className="bd">
        {/* Never folded: the group agrees on the penalty before the start. First, so that no keyboard ever
            reaches the field and nothing has to move for it. */}
        <section className="section no-fold loi-setup">
          <h2 className="bd-title">{t('The penalty')}</h2>
          <input
            className="friends-input preset-input"
            value={penalty}
            maxLength={MAX_PENALTY}
            placeholder={t('A sip')}
            aria-label={t('The penalty')}
            enterKeyHint="done"
            onChange={(e) => setPenalty(e.target.value)}
          />
          <p className="nf-opt-note">{t('Agree on it before you start: something everyone is fine with, like a sip of water or singing a line.')}</p>
        </section>
        <WhoStarts players={players} starterId={starterId} onPick={setStarterId} lead={!known && t('Everyone has a coin. The starter flips for the round: heads, one flip each; tails, two.')} />
        <div className="sticky-action">
          <BigButton
            size="xl"
            onClick={() => {
              setCoin('down');
              setG(newGame(players.length, Math.max(0, players.findIndex((p) => p.id === starterId)), cleanPenalty(penalty, t('A sip'))));
            }}
          >
            {t('Let’s go')}
          </BigButton>
        </div>
      </div>
    );
  }

  if (ended) {
    return (
      <Tally
        g={g}
        players={players}
        onAgain={() => {
          setEnded(false);
          setG(null);
        }}
        exit={exit}
      />
    );
  }

  const land = (next: (side: Side) => Game, ms: number) => {
    const came = flipCoin();
    setSide(came);
    setCoin('landing');
    sfx.tick();
    timer.current = window.setTimeout(
      () => {
        const n = next(came);
        const right = n.last?.call == null || n.last.call === came;
        setCoin('down');
        if (n.last?.call == null) sfx.pop();
        else if (right) sfx.tada();
        else sfx.boo();
        buzz(right ? 20 : [40, 40, 40]);
        // Another flip, or all or nothing: the same player goes on at once.
        if (g.phase === 'call' && n.phase !== 'over' && onTurn(n) === onTurn(g)) return setG(n);
        setThen(n);
        timer.current = window.setTimeout(() => goOn(n), HOLD_MS);
      },
      reducedMotion() ? 150 : ms,
    );
  };
  const goOn = (n: Game) => {
    window.clearTimeout(timer.current);
    setThen(null);
    setG(n);
  };
  const call = (c: Side) => {
    if (coin !== 'air') return;
    buzz(15);
    setCalled(c);
    land((came) => flip(g, c, came), LAND_MS);
  };
  return (
    <Table
      g={g}
      seen={then ?? g}
      players={players}
      coin={coin}
      side={side}
      called={called}
      onSkip={then ? () => goOn(then) : undefined}
      onRound={() => land((came) => difficulty(g, came), TOSS_MS)}
      onToss={() => {
        setCalled(null);
        sfx.pop();
        setCoin('air');
      }}
      onCall={call}
      onGame={setG}
      onEnd={() => setEnded(true)}
    />
  );
}

type Coin = 'air' | 'landing' | 'down';

/**
 * The coin's flight: up and turning over and over until it is called, then down onto `side`, a bounce,
 * and still. For the round (nobody calls) the whole way in one. Only moves things that take no room.
 */
function useToss(coin: Coin, side: Side) {
  const lift = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLSpanElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  const flying = useRef<{ up: Animation; spin: Animation; dim: Animation } | null>(null);
  const lies = useRef<Side>(side);
  useLayoutEffect(() => {
    const [l, b, sh] = [lift.current, body.current, shadow.current];
    if (!l || !b || !sh || reducedMotion()) return;
    const rise = l.offsetHeight * 0.62;
    const rest = lies.current === 'heads' ? 0 : 180;
    const x = (deg: number) => ({ transform: `rotateX(${deg}deg)` });
    if (coin === 'air') {
      flying.current = {
        up: l.animate([{ transform: 'none' }, { transform: `translateY(${-rise}px) rotate(5deg)` }], { duration: 420, easing: 'cubic-bezier(0.16, 0.8, 0.4, 1)', fill: 'forwards' }),
        spin: b.animate([x(rest), x(rest + 360)], { duration: SPIN_MS, iterations: Infinity }),
        dim: sh.animate([{}, { transform: 'scale(0.6)', opacity: 0.35 }], { duration: 420, fill: 'forwards' }),
      };
    } else if (coin === 'landing') {
      const f = flying.current;
      flying.current = null;
      const at = f ? rest + (((Number(f.spin.currentTime) || 0) % SPIN_MS) / SPIN_MS) * 360 : rest;
      const goal = side === 'heads' ? 0 : 180;
      // On from where it is, a few more turns, to the side it lies on.
      const end = Math.ceil((at + (f ? 360 : 1440) - goal) / 360) * 360 + goal;
      lies.current = side;
      const duration = f ? LAND_MS : TOSS_MS;
      const hit = f ? 0.52 : 0.68;
      const y = (n: number, tilt = 0) => ({ transform: `translateY(${n}px) rotate(${tilt}deg)` });
      l.animate(
        [
          ...(f ? [{ ...y(-rise, 5), easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' }] : [{ ...y(0), easing: 'cubic-bezier(0.16, 0.8, 0.4, 1)' }, { ...y(-rise, 5), offset: 0.34, easing: 'cubic-bezier(0.6, 0, 0.9, 0.6)' }]),
          { ...y(0, 2), offset: hit, easing: 'cubic-bezier(0.2, 0.7, 0.5, 1)' },
          { ...y(-rise * 0.16, -1), offset: hit + (1 - hit) * 0.4, easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)' },
          { ...y(0), offset: hit + (1 - hit) * 0.75 },
          y(0),
        ],
        { duration },
      );
      b.animate([{ ...x(at), easing: 'linear' }, { ...x(end - 34), offset: hit, easing: 'ease-out' }, { ...x(end + 16), offset: hit + (1 - hit) * 0.45, easing: 'ease-in-out' }, { ...x(end - 6), offset: hit + (1 - hit) * 0.78, easing: 'ease-in-out' }, x(end)], { duration });
      sh.animate([{ transform: f ? 'scale(0.6)' : 'none', opacity: f ? 0.35 : 1 }, ...(f ? [] : [{ transform: 'scale(0.6)', opacity: 0.35, offset: 0.34 }]), { transform: 'none', opacity: 1, offset: hit }, { transform: 'none', opacity: 1 }], { duration });
      f?.up.cancel();
      f?.spin.cancel();
      f?.dim.cancel();
    }
    // The toss is one thing: it starts as the coin leaves or comes down, whatever else changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coin]);
  return { lift, body, shadow };
}

const Mark = ({ ok }: { ok: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path pathLength={1} d={ok ? 'M5 12.8l4.6 4.6L19 7.4' : 'M6.8 6.8l10.4 10.4M17.2 6.8L6.8 17.2'} />
  </svg>
);

const Face = ({ p, className = '' }: { p: Player; className?: string }) => (
  <span className={`bd-avatar ${className}`} style={{ background: p.color }}>
    <Avatar name={p.name} color={p.color} photo={p.photo} />
  </span>
);

/**
 * The table, every part in its place from the first flip to the last: the round at the top left, the
 * coin that decided it at the top right, whose go it is between them (their picture comes up from their
 * seat), the coin over the felt with the coins given up lying on it, one line of what happened, and
 * everyone's seat. `seen` is the game with the flip just made in it, while its player is still up.
 */
function Table({ g, seen, players, coin, side, called, onSkip, onRound, onToss, onCall, onGame, onEnd }: {
  g: Game;
  seen: Game;
  players: Player[];
  coin: Coin;
  side: Side;
  called: Side | null;
  onSkip?: () => void;
  onRound: () => void;
  onToss: () => void;
  onCall: (c: Side) => void;
  onGame: (g: Game) => void;
  onEnd: () => void;
}) {
  const { lift, body, shadow } = useToss(coin, side);
  const seats = useRef(new Map<number, HTMLElement>());
  const upEls = useRef(new Map<number, HTMLElement>());
  const heap = useRef(new Map<number, HTMLElement>());
  const chosen = useRef<HTMLDivElement>(null);
  const was = useRef<{ up: Map<number, DOMRect>; heap: Set<number>; flips: Game['flips'] }>({ up: new Map(), heap: new Set(), flips: null });

  const up = g.phase === 'over' ? g.losers : [onTurn(g)];
  const player = players[up[0]] ?? players[0];
  const inMiddle = seen.order.length ? players.map((_, i) => i).filter((i) => seen.status[i] === 'middle') : [];
  const busy = coin !== 'down' || !!onSkip;

  // Whoever comes up comes from their seat, whoever is done goes back to it; a coin given up drops
  // from the player's hand onto the felt; the round's coin goes from the table to its corner.
  useLayoutEffect(() => {
    const before = was.current;
    const now = new Map([...upEls.current].map(([i, el]) => [i, el.getBoundingClientRect()]));
    for (const [i, el] of upEls.current) if (!before.up.has(i) && seats.current.get(i)) flyIn(el, seats.current.get(i)!.getBoundingClientRect(), 480);
    for (const [i, rect] of before.up) if (!now.has(i) && seats.current.get(i)) flyIn(seats.current.get(i)!, rect, 480);
    for (const i of inMiddle) if (!before.heap.has(i) && heap.current.get(i) && lift.current) flyIn(heap.current.get(i)!, lift.current.getBoundingClientRect(), 560);
    if (g.flips && !before.flips && chosen.current && lift.current) flyIn(chosen.current, lift.current.getBoundingClientRect(), 620);
    was.current = { up: now, heap: new Set(inMiddle), flips: g.flips };
  });

  const last = seen.last;
  const fresh = coin === 'down' && last?.call != null && g.phase !== 'over' && (onSkip || last.by === onTurn(g));
  const right = !!last && last.call === last.side;
  const name = (i: number) => players[i]?.name ?? '';
  const roundFlip = g.phase === 'difficulty';

  let word = '';
  let line = '';
  let tone = '';
  if (coin === 'air') [word, line] = [t('Heads or tails?'), t('Call it while it’s in the air.')];
  else if (coin === 'landing') word = called ? t('{name} calls {call}', { name: player.name, call: t(SIDE[called]) }) : '';
  else if (g.phase === 'over') {
    word = g.losers.length ? t('Unlucky: {names}', { names: g.losers.map(name).join(', ') }) : t('Nobody lost this round.');
    line = g.losers.length ? g.penalty : '';
    tone = g.losers.length ? 'bad' : 'good';
  } else if (fresh && last) {
    tone = right ? 'good' : 'bad';
    word = right ? t('{side}: right, {name} is safe', { side: t(SIDE[last.side]), name: name(last.by) }) : t('{side}: wrong', { side: t(SIDE[last.side]) });
    if (last.allIn && !right) line = t('{name} loses the round.', { name: name(last.by) });
    else if (g.phase === 'choice') line = t('All or nothing: one more flip. Right, and {name} is safe; wrong, and {name} loses the round.', { name: player.name });
    else if (!right) line = t('One more flip.');
  } else word = t('Flip the coin, then call it.');

  const sub = roundFlip ? t('decides the round') : g.phase === 'over' ? t('Round {n} is over', { n: g.round }) : g.allIn ? t('All or nothing') : g.phase === 'choice' ? t('Coin in the middle') : t('Flip {u} of {n}', { u: g.used + 1, n: g.flips ?? 1 });
  /** "2 flips each", its number standing out. */
  const flipsText = (n: 1 | 2) => {
    const [before, after] = (n === 1 ? t('1 flip each') : t('2 flips each')).split(String(n));
    return (
      <>
        {before}
        <em className="loi-flips">{n}</em>
        {after}
      </>
    );
  };

  return (
    <div className={`bd loi${players.length > 8 ? ' crowd' : ''}`} onClick={onSkip}>
      <div className="loi-top">
        <div className="loi-round">
          <span className="loi-round-n">{g.playoff ? t('Round {n}, play-off {p}', { n: g.round, p: g.playoff }) : t('Round {n}', { n: g.round })}</span>
          <span className="loi-penalty">{t('Penalty: {penalty}', { penalty: g.penalty })}</span>
        </div>
        <div className={`loi-up${up.length > 1 ? ' many' : ''}`}>
          <div className="loi-up-faces">
            {up.map((i) =>
              players[i] ? (
                <span
                  key={i}
                  ref={(el) => {
                    if (el) upEls.current.set(i, el);
                    else upEls.current.delete(i);
                  }}
                >
                  <Face p={players[i]} />
                </span>
              ) : null,
            )}
          </div>
          <span className="loi-up-name">{up.length === 1 ? player.name : ' '}</span>
          <span className="loi-up-sub">{sub}</span>
        </div>
        {/* What the starter flipped for the round, and what that means. */}
        <div className="loi-chosen" aria-live="polite">
          {g.flips ? (
            <div ref={chosen}>
              <CoinFace side={g.flips === 1 ? 'heads' : 'tails'} />
            </div>
          ) : (
            <div className="empty" />
          )}
          <span>{g.flips ? t(SIDE[g.flips === 1 ? 'heads' : 'tails']) : ' '}</span>
          <span>{g.flips ? flipsText(g.flips) : ' '}</span>
        </div>
      </div>

      <div className="loi-table">
        <div className="loi-felt" />
        <div className="loi-spot">
          <div className="loi-shadow" ref={shadow} />
          <div className="loi-lift" ref={lift}>
            <GoldCoin side={side} ref={body} />
          </div>
          {fresh && last && (
            <div key={`${g.round}-${g.playoff}-${last.by}-${seen.used}-${last.allIn}`} className={`loi-verdict ${right ? 'good' : 'bad'}`} aria-hidden="true">
              <i />
              <i />
              <span><Mark ok={right} /></span>
            </div>
          )}
        </div>
        {/* The coins given up, lying there, each with whose it is. */}
        <div className="loi-heap" role="img" aria-label={t('Coins in the middle: {n}', { n: inMiddle.length })} style={{ '--n': Math.max(5, inMiddle.length) } as CSSProperties}>
          {inMiddle.map((i, k) => (
            <span
              key={i}
              className="loi-lying"
              style={{ '--turn': `${((k * 47) % 30) - 15}deg`, '--drop': `${(k * 5) % 9}px` } as CSSProperties}
              ref={(el) => {
                if (el) heap.current.set(i, el);
                else heap.current.delete(i);
              }}
            >
              <CoinFace side={k % 2 ? 'heads' : 'tails'} />
              <Face p={players[i]} />
            </span>
          ))}
        </div>
      </div>

      <div className="loi-says" aria-live="polite">
        {roundFlip ? (
          <div className="loi-stakes">
            {(['heads', 'tails'] as const).map((s) => (
              <div key={s} className={onSkip ? (side === s ? 'on' : 'off') : ''}>
                <CoinFace side={s} />
                <span>
                  <b>{t(SIDE[s])}</b>
                  {flipsText(s === 'heads' ? 1 : 2)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <>
            <p className={`loi-word ${tone}`}>{word}</p>
            <p className="loi-line">{line}</p>
          </>
        )}
      </div>

      <div className="loi-seats" style={{ '--cols': players.length <= 6 ? players.length : Math.ceil(players.length / 2) } as CSSProperties}>
        {players.map((p, i) => {
          const st = seen.phase === 'over' && seen.losers.includes(i) ? 'lost' : seen.status[i];
          return (
            <div key={p.id} className={`loi-seat ${st}${up.includes(i) ? ' away' : ''}`} aria-label={`${p.name}: ${t(STATUS[st])}`} role="group">
              <span className="loi-seat-place">
                <span
                  className="loi-seat-face"
                  ref={(el) => {
                    if (el) seats.current.set(i, el);
                    else seats.current.delete(i);
                  }}
                >
                  <Face p={p} />
                </span>
                {st !== 'waiting' && <span className="loi-badge">{st === 'middle' ? <CoinFace /> : <Mark ok={st === 'safe'} />}</span>}
              </span>
              <span className="loi-seat-name">{p.name}</span>
              <span className="loi-seat-status">{st === 'waiting' ? ' ' : st === 'middle' ? t('Middle') : t(STATUS[st])}</span>
            </div>
          );
        })}
      </div>

      <div className="sticky-action loi-act">
        {roundFlip && (
          <BigButton size="xl" disabled={busy} onClick={onRound}>
            {t('Flip for the round')}
          </BigButton>
        )}
        {g.phase === 'call' &&
          (coin === 'air' ? (
            (['heads', 'tails'] as const).map((s) => (
              <BigButton key={s} size="xl" onClick={() => onCall(s)}>
                {t(SIDE[s])}
              </BigButton>
            ))
          ) : (
            <BigButton size="xl" disabled={busy} onClick={onToss}>
              {t('Flip the coin')}
            </BigButton>
          ))}
        {g.phase === 'choice' && (
          <>
            <BigButton size="xl" variant="glass" onClick={() => onGame(stay(g))}>
              {t('Leave it in the middle')}
            </BigButton>
            <BigButton size="xl" onClick={() => onGame(allOrNothing(g))}>
              {t('All or nothing')}
            </BigButton>
          </>
        )}
        {g.phase === 'over' && (
          <>
            <BigButton size="xl" variant="glass" onClick={onEnd}>
              {t('End game')}
            </BigButton>
            <BigButton size="xl" onClick={() => onGame(nextRound(g))}>
              {t('Next round')}
            </BigButton>
          </>
        )}
      </div>
    </div>
  );
}

/** The end: how many rounds everyone lost. */
function Tally({ g, players, onAgain, exit }: { g: Game; players: Player[]; onAgain: () => void; exit: () => void }) {
  const rounds = g.phase === 'over' ? g.round : g.round - 1;
  return (
    <div className="bd">
      <div className="bd-head center">
        <span className="kicker">{t('Rounds played: {n}', { n: rounds })}</span>
        <h2 className="bd-title big">{t('Rounds lost')}</h2>
      </div>
      <section className="panel">
        <div className="ftd-tally">
          {players
            .map((p, i) => ({ p, n: g.tally[i] ?? 0 }))
            .sort((a, b) => b.n - a.n)
            .map(({ p, n }) => (
              <div key={p.id} className="ftd-tally-row">
                <span className="bd-avatar xs" style={{ background: p.color }}>
                  <Avatar name={p.name} color={p.color} photo={p.photo} />
                </span>
                <span className="ftd-tally-name">{p.name}</span>
                <span className="ftd-tally-num">{n}</span>
              </div>
            ))}
        </div>
      </section>
      <Finished game="luck-of-the-irish" end />
      <EndActions again={onAgain} exit={exit} />
    </div>
  );
}
