import { useState } from 'react';
import BigButton from '../../components/BigButton';
import { BankFinish, BankTable } from '../../components/BankDice';
import WhoStarts from '../../components/WhoStarts';
import { t } from '../../i18n';
import { nextTurn } from '../../lib/pushLuck';
import { pick } from '../../lib/random';
import { useCrewButton, usePlaying } from '../../lib/turn';
import { useApp } from '../../state/AppState';
import type { GameProps } from '../types';
import { bank, newGame, roll, rollPoints, TARGET, type Game } from './logic';


/** What the last roll, or the end of the turn, did. */
function said(g: Game) {
  if (g.end?.kind === 'seven') return t('Seven! {n} points banked, the turn is over.', { n: g.end.points });
  if (g.end) return t('{n} points banked.', { n: g.end.points });
  if (!g.last) return t('Roll as long as you like. A 7 banks what you have.');
  const [a, b] = g.last;
  return a === b ? t('Double {d}: +{n}', { d: a, n: rollPoints(a, b) }) : t('+{n}', { n: rollPoints(a, b) });
}

export default function SevensOut({ players, exit }: GameProps) {
  const known = useApp().knows('sevens-out');
  const [starterId, setStarterId] = useState(() => pick(players).id);
  const [g, setG] = useState<Game | null>(null);
  usePlaying(!!g);
  useCrewButton(g ? null : 'crew');

  if (!g) {
    return (
      <div className="bd">
        <WhoStarts players={players} starterId={starterId} onPick={setStarterId} lead={!known && t('Then the dice go round to the left. First to {n} wins.', { n: TARGET })} />
        <div className="sticky-action">
          <BigButton size="xl" onClick={() => setG(newGame(players.length, Math.max(0, players.findIndex((p) => p.id === starterId))))}>
            {t('Let’s go')}
          </BigButton>
        </div>
      </div>
    );
  }
  if (g.winner != null) return <BankFinish g={g} players={players} game="sevens-out" onAgain={() => setG(null)} exit={exit} />;
  return <BankTable g={g} players={players} dice={2} said={said(g)} onRolled={(v) => setG(roll(g, v))} onBank={() => setG(bank(g))} onNext={() => setG(nextTurn(g))} />;
}
