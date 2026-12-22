import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';
import { reducedMotion } from '../lib/cardFly';
import { buzz, celebrate, sfx } from '../lib/fx';
import { throwDice, type LuckGame } from '../lib/pushLuck';
import { useTurnBubble } from '../lib/turn';
import type { Player } from '../state/AppState';
import FeltDice, { THROW_MS } from '../games/number-flip/FeltDice';
import Avatar from './Avatar';
import BigButton from './BigButton';
import EndActions from './EndActions';
import Finished from './Finished';
import NextName from './NextName';
import './BankDice.css';

/** Who's on: their avatar, their name, and a line under it. */
export function OnTurn({ player, sub }: { player: Player | undefined; sub: ReactNode }) {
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
    </div>
  );
}

/** Everyone's banked points on the way to the target; the player on turn stands out. */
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
            <span className="fk-chip-score">{g.scores[i]}</span>
          </span>
          <span className="fk-chip-name">{p.name}</span>
          <span className="fk-chip-bar">
            <i style={{ transform: `scaleX(${Math.min(1, g.scores[i] / g.target)})` }} />
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * A bank-or-roll dice game's table (Sevens Out, Pigs with dice): the banked scores, who's on with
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
      <OnTurn player={up} sub={t('This turn: {n} · Banked: {total}', { n: g.turn, total: g.scores[g.current] })} />
      <p className="bank-says center" aria-live="polite">
        {rolling ? ' ' : said}
      </p>
      <div className="bank-felt">
        <FeltDice values={thrown ?? g.last} rolls={throws} count={dice} />
      </div>
      <div className="tt-foot">
        {g.end ? (
          <div className="sticky-action">
            <BigButton size="xl" variant="light" onClick={onNext}>
              <NextName text={t('Next: {name} →')} name={players[(g.current + 1) % players.length].name} />
            </BigButton>
          </div>
        ) : (
          <div className="sticky-action stack">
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

/** The end of a bank-or-roll game: the winner, everyone's banked points, play again or leave. */
export function BankFinish({ g, players, game, onAgain, exit }: { g: LuckGame; players: Player[]; game: string; onAgain: () => void; exit: () => void }) {
  const winner = players[g.winner ?? 0];
  useEffect(() => celebrate(), []);
  return (
    <div className="bd">
      <div className="bd-head center">
        <span className="kicker">{t('{n} points', { n: g.target })}</span>
        <h2 className="bd-title big">{t('{name} wins', { name: winner.name })}</h2>
      </div>
      <section className="panel">
        <h3 className="section-title">{t('Scores')}</h3>
        <div className="ftd-tally">
          {players
            .map((p, i) => ({ p, s: g.scores[i] }))
            .sort((a, b) => b.s - a.s)
            .map(({ p, s }) => (
              <div key={p.id} className="ftd-tally-row">
                <span className="bd-avatar xs" style={{ background: p.color }}>
                  <Avatar name={p.name} color={p.color} photo={p.photo} />
                </span>
                <span className="ftd-tally-name">{p.name}</span>
                <span className="ftd-tally-num">{t('{n} points', { n: s })}</span>
              </div>
            ))}
        </div>
      </section>
      <Finished game={game} end />
      <EndActions again={onAgain} exit={exit} />
    </div>
  );
}
