import { useEffect, useState } from 'react';
import Alert from '../../components/Alert';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import PickTwo, { pickedOf } from '../../components/PickTwo';
import PlayingCard from '../../components/PlayingCard';
import { t } from '../../i18n';
import { celebrate, sfx } from '../../lib/fx';
import { useCrewButton, usePlaying, useResetButton } from '../../lib/turn';
import { useApp, type Player } from '../../state/AppState';
import type { GameProps } from '../types';
import { canFlip, flip, flipBoth, held, newWar, type Side, type War as Game } from './logic';
import './War.css';

export default function War({ players, exit }: GameProps) {
  const known = useApp().knows('war');
  const [pair, setPair] = useState<string[]>(() => players.slice(0, 2).map((p) => p.id));
  const [g, setG] = useState<Game | null>(null);
  const [asking, setAsking] = useState(false);
  const two = pickedOf(players, pair);
  usePlaying(!!g);
  useCrewButton(g ? null : 'crew');
  useResetButton(g && g.winner == null && g.battles > 0 ? () => setAsking(true) : null);
  const won = g?.winner;
  useEffect(() => {
    if (won != null) celebrate();
  }, [won]);

  if (!g || two.length < 2) {
    return (
      <div className="bd">
        {players.length > 2 ? (
          <PickTwo players={players} picked={pair} onChange={setPair} lead={!known && t('A duel for two. Put the phone between you: the top half is for the player opposite.')} />
        ) : (
          <div className="bd-head">
            <h2 className="bd-title">{t('{a} against {b}', { a: two[0]?.name ?? '', b: two[1]?.name ?? '' })}</h2>
            {!known && <p className="lead">{t('A duel for two. Put the phone between you: the top half is for the player opposite.')}</p>}
          </div>
        )}
        <div className="sticky-action">
          <BigButton size="xl" disabled={two.length < 2} onClick={() => setG(newWar())}>
            {two.length < 2 ? t('Pick two players') : t('Deal the cards')}
          </BigButton>
        </div>
      </div>
    );
  }

  if (g.winner != null) {
    const w = g.winner === 'draw' ? null : two[g.winner];
    return (
      <div className="bd">
        <div className="bd-head center">
          <span className="kicker">{t('Battles: {n}', { n: g.battles })}</span>
          <h2 className="bd-title big">{w ? t('{name} wins', { name: w.name }) : t('A draw')}</h2>
          {w && g.wars > 0 && <p className="lead">{t('{name} couldn’t lay down a whole war.', { name: two[g.winner === 0 ? 1 : 0].name })}</p>}
        </div>
        <Finished game="war" players={two} end />
        <EndActions again={() => setG(null)} exit={exit} />
      </div>
    );
  }

  const tap = (s: Side) => {
    if (!canFlip(g, s)) return;
    sfx.tick();
    setG(flip(g, s));
  };

  return (
    <div className="bd war">
      <Half g={g} side={1} player={two[1]} onFlip={() => tap(1)} />
      <p className="war-said center" aria-live="polite">
        {said(g, two)}
      </p>
      <Half g={g} side={0} player={two[0]} onFlip={() => tap(0)} />
      <div className="sticky-action">
        <BigButton
          size="xl"
          variant="glass"
          onClick={() => {
            sfx.tick();
            setG(flipBoth(g));
          }}
        >
          {t('Flip for both')}
        </BigButton>
      </div>
      {asking && (
        <Alert
          title={t('Start over?')}
          text={t('The cards are dealt again.')}
          action={t('Start over')}
          onConfirm={() => {
            setAsking(false);
            setG(null);
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/** What just happened, in the middle of the table. (After a tie the two face-up cards are already in the pot.) */
function said(g: Game, two: Player[]) {
  if (g.done && g.taker != null) return t('{name} takes the cards', { name: two[g.taker].name });
  if (g.wars > 0) return t('War! Three cards face down, then one face up. Cards at stake: {n}', { n: g.pot.length + (g.done ? 0 : (g.face[0] ? 1 : 0) + (g.face[1] ? 1 : 0)) });
  if (!g.face[0] && !g.face[1]) return t('Tap your pile to flip your top card');
  return t('Waiting for {name}', { name: two[g.face[0] ? 1 : 0].name });
}

/** One player's half: their pile to tap and the card they flipped. The top half is turned to face the other side of the table. */
function Half({ g, side, player, onFlip }: { g: Game; side: Side; player: Player; onFlip: () => void }) {
  const can = canFlip(g, side);
  const card = g.face[side];
  return (
    <section className={`war-half${side === 1 ? ' far' : ''}${g.done && g.taker === side ? ' took' : ''}`} aria-label={player.name}>
      <div className="war-who">
        <span className="bd-avatar xs" style={{ background: player.color }}>
          <Avatar name={player.name} color={player.color} photo={player.photo} />
        </span>
        <span className="war-name">{player.name}</span>
        <span className="war-count">{t('Cards: {n}', { n: held(g, side) })}</span>
      </div>
      <div className="war-row">
        <button type="button" className={`war-pile${can ? ' ready' : ''}`} disabled={!can} onClick={onFlip} aria-label={t('Flip {name}’s card', { name: player.name })}>
          <PlayingCard faceUp={false} size="lg" />
        </button>
        <div className="war-face">{card ? <PlayingCard key={`${card.value}${card.suit}`} card={card} size="lg" /> : <span className="war-slot" aria-hidden="true" />}</div>
      </div>
    </section>
  );
}
