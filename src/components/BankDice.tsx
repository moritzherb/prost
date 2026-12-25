import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';
import { reducedMotion } from '../lib/cardFly';
import { buzz, sfx } from '../lib/fx';
import { lastTurn, throwDice, type LuckGame } from '../lib/pushLuck';
import { useTurnBubble } from '../lib/turn';
import type { Player } from '../state/AppState';
import FeltDice, { THROW_MS } from '../games/number-flip/FeltDice';
import Avatar from './Avatar';
import BigButton from './BigButton';
import NextName from './NextName';
import './BankDice.css';

/** Who's on: their avatar, their name, a line under it, and on the right what a game puts there. */
export function OnTurn({ player, sub, children }: { player: Player | undefined; sub: ReactNode; children?: ReactNode }) {
  useTurnBubble(player);
  if (!player) return null;
  return (
    <div className="kc-status">
      <div className="bd-player">
        <span className="bd-avatar" style={{ background: player.color }}>
          <Avatar name={player.name} color={player.color} photo={player.photo} />
        </span>
        <span className="bd-player-text">
          <span className="bd-player-name">{player.name}</span>
          <span className="bd-player-sub">{sub}</span>
        </span>
      </div>
      {children}
    </div>
  );
}

/** What a roll did, big on a slip like the pigs' own: the points, or a turn that's lost. */
export function Slip({ name, sub, bad = false }: { name: string; sub?: string; bad?: boolean }) {
  return (
    <div className={`bank-slip${bad ? ' bad' : ''}`}>
      <span className="sw-result-name">{name}</span>
      {sub && <span className="sw-result-sub">{sub}</span>}
    </div>
  );
}

/** How long banked points fly from the turn's subtotal to the score (ms). */
const BANK_FLY_MS = 460;

/** The points just banked: they fly from the turn's subtotal into the player's score. */
function Banked({ points }: { points: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const to = document.querySelector('.fk-chip.on .fk-chip-score');
    if (!el || !to || reducedMotion()) return;
    const [a, b] = [el.getBoundingClientRect(), to.getBoundingClientRect()];
    const move = `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px)`;
    el.animate(
      [{ transform: 'none' }, { opacity: 1, transform: `${move} scale(0.6)`, offset: 0.85 }, { opacity: 0, transform: `${move} scale(0.5)` }],
      { duration: BANK_FLY_MS, easing: 'cubic-bezier(0.77, 0, 0.175, 1)', fill: 'forwards' },
    );
  }, []);
  return (
    <span ref={ref} className="mx-claim-value">
      +{points}
    </span>
  );
}

/** A score that counts up to its new value once the banked points have reached it. */
function Counted({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (shown === value) return void (from.current = value);
    const still = reducedMotion();
    const id = window.setTimeout(() => setShown(still ? value : shown + Math.ceil((value - shown) / 8)), still ? 0 : shown === from.current ? BANK_FLY_MS * 0.8 : 40);
    return () => window.clearTimeout(id);
  }, [shown, value]);
  return <>{shown}</>;
}

/** Everyone's banked points; the player on turn stands out. */
function Scores({ g, players }: { g: LuckGame; players: Player[] }) {
  const strip = useRef<HTMLDivElement>(null);
  const on = useRef<HTMLDivElement>(null);
  // Only the strip scrolls to the player on turn (scrollIntoView would move the page on iPhones).
  useEffect(() => {
    const s = strip.current;
    const c = on.current;
    if (s && c) s.scrollTo({ left: c.offsetLeft - (s.clientWidth - c.offsetWidth) / 2, behavior: 'smooth' });
  }, [g.current]);
  return (
    <div className="fk-board" ref={strip} aria-label={t('Banked points')}>
      {players.map((p, i) => (
        <div key={p.id} ref={i === g.current ? on : undefined} className={`fk-chip${i === g.current ? ' on' : ''}`}>
          <span className="fk-chip-top">
            <span className="bd-avatar xs" style={{ background: p.color }}>
              <Avatar name={p.name} color={p.color} photo={p.photo} />
            </span>
            <span className="fk-chip-score">
              <Counted value={g.scores[i]} />
            </span>
          </span>
          <span className="fk-chip-name">{p.name}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * A bank-or-roll dice game's table (Pigs with dice): the banked scores, who's on with
 * the turn's subtotal, what the last roll did, the dice, and Roll / Bank, or the hand-over once the
 * turn is over. The dice are drawn at the tap and handed to `onRolled` once they lie still.
 */
export function BankTable({ g, players, dice, said, onRolled, onBank, onNext }: {
  g: LuckGame;
  players: Player[];
  dice: number;
  /** What the last roll or the end of the turn did (already translated). */
  said: ReactNode;
  onRolled: (values: number[]) => void;
  onBank: () => void;
  onNext: () => void;
}) {
  const [thrown, setThrown] = useState<number[] | null>(null);
  const [throws, setThrows] = useState(0);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const rolling = thrown != null;
  const up = players[g.current];

  const roll = () => {
    if (rolling || g.end || g.winner != null) return;
    const values = throwDice(dice);
    setThrown(values);
    setThrows((n) => n + 1);
    sfx.tick();
    timer.current = window.setTimeout(
      () => {
        setThrown(null);
        onRolled(values);
      },
      reducedMotion() ? 150 : THROW_MS,
    );
  };

  return (
    <div className="bd bank-dice">
      <Scores g={g} players={players} />
      <OnTurn player={up} sub={`${t('your turn')}: ${t('Round {n} of {total}', { n: g.round, total: g.rounds })}`}>
        {g.end?.kind === 'banked' ? <Banked points={g.end.points} /> : <span className="mx-claim-value">+{g.turn}</span>}
      </OnTurn>
      <div key={`${throws}-${!!g.end}`} className="bank-says center" aria-live="polite">
        {rolling ? null : said}
      </div>
      <div className="bank-felt">
        <FeltDice values={thrown ?? g.last} rolls={throws} count={dice} />
      </div>
      <div className="tt-foot">
        {/* Keyed: without it Roll became Next, still green while it changed over. */}
        {g.end ? (
          <div key="next" className="sticky-action">
            <BigButton size="xl" variant="light" onClick={onNext}>
              {lastTurn(g) ? t('See the final results') : <NextName text={t('Next: {name} →')} name={players[(g.current + 1) % players.length].name} />}
            </BigButton>
          </div>
        ) : (
          <div key="roll" className="sticky-action stack">
            <BigButton size="xl" disabled={rolling} onClick={roll}>
              {t('Roll')}
            </BigButton>
            <BigButton
              variant="glass"
              disabled={rolling || g.turn === 0}
              onClick={() => {
                sfx.pop();
                buzz(20);
                onBank();
              }}
            >
              {t('Bank {n} points', { n: g.turn })}
            </BigButton>
          </div>
        )}
      </div>
    </div>
  );
}
