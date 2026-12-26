import { useEffect, useRef, useState } from 'react';
import Avatar from '../../components/Avatar';
import { OnTurn } from '../../components/BankDice';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import WhoStarts from '../../components/WhoStarts';
import { t, tx } from '../../i18n';
import { reducedMotion } from '../../lib/cardFly';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { throwDice } from '../../lib/pushLuck';
import { pick } from '../../lib/random';
import { useCrewButton, usePlaying } from '../../lib/turn';
import { useApp, type Player } from '../../state/AppState';
import FeltDice, { THROW_MS } from '../number-flip/FeltDice';
import type { GameProps } from '../types';
import Beer from './Beer';
import RoleIcon, { RoleMark } from './RoleIcon';
import { newGame, nextRound, roll, ROLES, roundOver, tally, type Game, type Role } from './logic';
import './ReadySteadyGo.css';

const ROLE_NAME: Record<Role, string> = {
  choose: tx('Chooses the drink'),
  buy: tx('Buys it'),
  drink: tx('Drinks it'),
};
const ROLE_SIX: Record<Role, string> = {
  choose: tx('First 6'),
  buy: tx('Second 6'),
  drink: tx('Third 6'),
};

export default function ReadySteadyGo({ players, exit }: GameProps) {
  const known = useApp().knows('ready-steady-go');
  const [starterId, setStarterId] = useState(() => pick(players).id);
  const [g, setG] = useState<Game | null>(null);
  const [ended, setEnded] = useState(false);
  const [thrown, setThrown] = useState<number[] | null>(null);
  const [throws, setThrows] = useState(0);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  usePlaying(!!g);
  useCrewButton(g ? null : 'crew');

  if (!g) {
    return (
      <div className="bd">
        <WhoStarts players={players} starterId={starterId} onPick={setStarterId} lead={!known && t('Then the die goes round to the left. The first 6 chooses the drink, the second buys it, the third drinks it.')} />
        <div className="sticky-action">
          <BigButton size="xl" onClick={() => setG(newGame(players.length, Math.max(0, players.findIndex((p) => p.id === starterId))))}>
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

  const over = roundOver(g);
  const rolling = thrown != null;
  const up = players[g.current] ?? players[0];
  const throwIt = () => {
    if (rolling || over) return;
    const v = throwDice(1);
    setThrown(v);
    setThrows((n) => n + 1);
    sfx.tick();
    timer.current = window.setTimeout(
      () => {
        setThrown(null);
        if (v[0] === 6) buzz(30);
        setG(roll(g, players.length, v[0]));
      },
      reducedMotion() ? 150 : THROW_MS,
    );
  };

  let said = known ? '' : t('Roll until three 6s have come.');
  if (over) said = t('Round over: {chooser} chooses, {buyer} buys, {drinker} drinks.', { chooser: players[g.roles[0]].name, buyer: players[g.roles[1]].name, drinker: players[g.roles[2]].name });
  else if (g.last) {
    const by = players[g.last.by].name;
    said = g.last.value === 6 ? t('A 6! {name}: {role}.', { name: by, role: t(ROLE_NAME[ROLES[g.roles.length - 1]]) }) : t('{name} rolled a {n}.', { name: by, n: g.last.value });
  }

  return (
    <div className="bd rsg">
      <div className="rsg-head">
        {over ? (
          <div className="bd-head center">
            <span className="kicker">{t('Round {n}', { n: g.round })}</span>
          </div>
        ) : (
          <OnTurn player={up} sub={t('Round {n}', { n: g.round })} />
        )}
      </div>
      <div className="rsg-above">
        <p className="rsg-says center" aria-live="polite">
          {rolling ? ' ' : said}
        </p>
        <div className="rsg-items">
          {ROLES.map((r) => (
            <RoleIcon key={r} role={r} />
          ))}
        </div>
      </div>
      <div className="rsg-roles">
        {ROLES.map((r, i) => {
          const p = g.roles[i] != null ? players[g.roles[i]] : undefined;
          return (
            <div key={r} className={`rsg-role${p ? ' on' : ''}`}>
              <span className="rsg-role-six">{t(ROLE_SIX[r])}</span>
              {p ? (
                <span className="bd-avatar sm" style={{ background: p.color }}>
                  <Avatar name={p.name} color={p.color} photo={p.photo} />
                </span>
              ) : (
                <span className="rsg-role-empty" aria-hidden="true">
                  ?
                </span>
              )}
              <span className="rsg-role-name">{p ? p.name : '–'}</span>
              <span className="rsg-role-what">{t(ROLE_NAME[r])}</span>
            </div>
          );
        })}
      </div>
      {!over && (
        <div className="rsg-felt">
          <FeltDice values={thrown ?? (g.last ? [g.last.value] : null)} rolls={throws} count={1} />
        </div>
      )}
      <div className="sticky-action stack">
        {over ? (
          <>
            <BigButton size="xl" onClick={() => setG(nextRound(g))}>
              {t('Next round')}
            </BigButton>
            <BigButton variant="glass" onClick={() => setEnded(true)}>
              {t('End game')}
            </BigButton>
          </>
        ) : (
          <BigButton size="xl" disabled={rolling} onClick={throwIt}>
            {t('Roll')}
          </BigButton>
        )}
      </div>
    </div>
  );
}

/** The end: how often everyone chose, bought and drank. Nobody wins. */
function Tally({ g, players, onAgain, exit }: { g: Game; players: Player[]; onAgain: () => void; exit: () => void }) {
  const counts = tally(g, players.length);
  const rounds = g.history.length + (roundOver(g) ? 1 : 0);
  useEffect(() => celebrate(), []);
  return (
    <div className="bd rsg-end">
      <div className="bd-head center">
        <span className="kicker">{t('Rounds played: {n}', { n: rounds })}</span>
        <h2 className="bd-title big">{t('Who did what')}</h2>
      </div>
      <div className="rsg-list">
        <Beer />
        <section className="panel rsg-tally">
          <div className="ftd-tally">
            {players.map((p, i) => (
              <div key={p.id} className="ftd-tally-row">
                <span className="bd-avatar xs" style={{ background: p.color }}>
                  <Avatar name={p.name} color={p.color} photo={p.photo} />
                </span>
                <span className="ftd-tally-name">{p.name}</span>
                <span className="rsg-counts" role="img" aria-label={t('Chose {a} · Bought {b} · Drank {c}', { a: counts[i].choose, b: counts[i].buy, c: counts[i].drink })}>
                  {ROLES.map((r) => (
                    <span key={r}>
                      <RoleMark role={r} />
                      {counts[i][r]}
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
      <Finished game="ready-steady-go" end />
      <EndActions again={onAgain} exit={exit} />
    </div>
  );
}
