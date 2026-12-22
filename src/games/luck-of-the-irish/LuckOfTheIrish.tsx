import { useEffect, useRef, useState } from 'react';
import Avatar from '../../components/Avatar';
import { OnTurn } from '../../components/BankDice';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import WhoStarts from '../../components/WhoStarts';
import { t, tx } from '../../i18n';
import { reducedMotion } from '../../lib/cardFly';
import { buzz, sfx } from '../../lib/fx';
import { pick } from '../../lib/random';
import { useCrewButton, usePlaying } from '../../lib/turn';
import { useApp, type Player } from '../../state/AppState';
import type { GameProps } from '../types';
import { allOrNothing, cleanPenalty, difficulty, flip, flipCoin, MAX_PENALTY, newGame, nextRound, onTurn, stay, type Game, type Side, type Status } from './logic';
import './LuckOfTheIrish.css';

const SIDE: Record<Side, string> = { heads: tx('Heads'), tails: tx('Tails') };
const STATUS: Record<Status, string> = { waiting: tx('Still to flip'), safe: tx('Safe'), middle: tx('In the middle'), lost: tx('Lost') };
/** How long the coin takes to come down once it's called (or, for the round's flip, once it's tossed). */
const LAND_MS = 700;

export default function LuckOfTheIrish({ players, exit }: GameProps) {
  const known = useApp().knows('luck-of-the-irish');
  const [starterId, setStarterId] = useState(() => pick(players).id);
  const [penalty, setPenalty] = useState('');
  const [g, setG] = useState<Game | null>(null);
  const [ended, setEnded] = useState(false);
  // The coin: in the air (waiting for the call), coming down, or lying there.
  const [coin, setCoin] = useState<'air' | 'landing' | 'down'>('down');
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  usePlaying(!!g);
  useCrewButton(g ? null : 'crew');

  if (!g) {
    return (
      <div className="bd">
        <WhoStarts players={players} starterId={starterId} onPick={setStarterId} lead={!known && t('Everyone has a coin. The starter flips for the round: heads, one flip each; tails, two.')} />
        {/* Never folded: the group agrees on the penalty before the start. */}
        <section className="section no-fold">
          <h3 className="section-title">{t('The penalty')}</h3>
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

  const up = players[onTurn(g)] ?? players[0];
  const land = (then: (side: Side) => Game) => {
    const side = flipCoin();
    setCoin('landing');
    sfx.tick();
    timer.current = window.setTimeout(
      () => {
        setCoin('down');
        setG(then(side));
      },
      reducedMotion() ? 150 : LAND_MS,
    );
  };
  const busy = coin !== 'down';
  const call = (c: Side) => {
    if (coin !== 'air') return;
    buzz(15);
    land((side) => flip(g, c, side));
  };

  const name = (i: number) => players[i]?.name ?? '';
  const last = g.last;
  let said = '';
  if (busy) said = coin === 'air' ? t('Call it while it’s in the air!') : ' ';
  else if (g.phase === 'over') said = g.losers.length ? t('Unlucky this round: {names}. Penalty: {penalty}', { names: g.losers.map(name).join(', '), penalty: g.penalty }) : t('Nobody lost this round.');
  else if (last && last.call == null) said = last.side === 'heads' ? t('Heads: one flip each this round.') : t('Tails: two flips each this round.');
  else if (last) {
    const right = last.call === last.side;
    const what = t('{name} called {call}: {side}.', { name: name(last.by), call: t(SIDE[last.call!]), side: t(SIDE[last.side]) });
    said = `${what} ${right ? t('Safe!') : last.allIn ? t('All or nothing lost: {name} loses the round.', { name: name(last.by) }) : g.phase === 'choice' ? t('The coin goes in the middle.') : t('Wrong. One more flip.')}`;
  }
  const inMiddle = g.status.filter((s) => s === 'middle').length;
  const sub =
    g.phase === 'difficulty'
      ? t('flips for the round')
      : g.phase === 'over'
        ? t('Round {n} is over', { n: g.round })
        : g.allIn
          ? t('All or nothing!')
          : g.phase === 'choice'
            ? t('Coin in the middle')
            : t('Flip {u} of {n}', { u: g.used + 1, n: g.flips ?? 1 });

  return (
    <div className="bd loi">
      <div className="loi-top">
        <span className="kicker">{g.playoff ? t('Round {n}, play-off {p}', { n: g.round, p: g.playoff }) : t('Round {n}', { n: g.round })}</span>
        <span className="loi-penalty">{t('Penalty: {penalty}', { penalty: g.penalty })}</span>
      </div>
      {g.phase !== 'over' && <OnTurn player={up} sub={sub} />}
      <div className="loi-seats">
        {players.map((p, i) => (
          <div key={p.id} className={`loi-seat ${g.status[i]}${g.phase === 'over' && g.losers.includes(i) ? ' unlucky' : ''}`}>
            <span className="bd-avatar xs" style={{ background: p.color }}>
              <Avatar name={p.name} color={p.color} photo={p.photo} />
            </span>
            <span className="loi-seat-name">{p.name}</span>
            <span className="loi-seat-status">{t(STATUS[g.status[i]])}</span>
          </div>
        ))}
      </div>
      <div className="loi-table">
        <div className={`loi-coin ${coin}`} aria-hidden="true">
          <span>{coin === 'air' || coin === 'landing' || !last ? '?' : t(SIDE[last.side])}</span>
        </div>
        <p className="loi-middle">{t('Coins in the middle: {n}', { n: inMiddle })}</p>
      </div>
      <p className="loi-says center" aria-live="polite">
        {said}
      </p>

      <div className="sticky-action stack">
        {g.phase === 'difficulty' && (
          <BigButton size="xl" disabled={busy} onClick={() => land((side) => difficulty(g, side))}>
            {t('Flip for the round')}
          </BigButton>
        )}
        {g.phase === 'call' &&
          (coin === 'air' ? (
            <div className="loi-calls">
              {(['heads', 'tails'] as const).map((s) => (
                <BigButton key={s} size="xl" onClick={() => call(s)}>
                  {t(SIDE[s])}
                </BigButton>
              ))}
            </div>
          ) : (
            <BigButton
              size="xl"
              disabled={busy}
              onClick={() => {
                sfx.pop();
                setCoin('air');
              }}
            >
              {t('Flip the coin')}
            </BigButton>
          ))}
        {g.phase === 'choice' && (
          <>
            <p className="loi-choice center">{t('All or nothing: one more flip. Right, and {name} is safe; wrong, and {name} loses the round.', { name: up.name })}</p>
            <BigButton size="xl" onClick={() => setG(allOrNothing(g))}>
              {t('All or nothing')}
            </BigButton>
            <BigButton variant="glass" onClick={() => setG(stay(g))}>
              {t('Leave it in the middle')}
            </BigButton>
          </>
        )}
        {g.phase === 'over' && (
          <>
            <BigButton size="xl" onClick={() => setG(nextRound(g))}>
              {t('Next round')}
            </BigButton>
            <BigButton variant="glass" onClick={() => setEnded(true)}>
              {t('End game')}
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
