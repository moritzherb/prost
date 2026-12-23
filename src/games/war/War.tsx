import { useEffect, useState, type CSSProperties } from 'react';
import Alert from '../../components/Alert';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import PickTwo from '../../components/PickTwo';
import PlayingCard from '../../components/PlayingCard';
import { t } from '../../i18n';
import { celebrate, sfx } from '../../lib/fx';
import { reducedMotion } from '../../lib/cardFly';
import { useCrewButton, usePlaying, useResetButton } from '../../lib/turn';
import { useApp, type Player } from '../../state/AppState';
import type { GameProps } from '../types';
import type { Card } from '../../lib/cards';
import { canFlip, flip, flipBoth, held, newWar, type Side, type War as Game } from './logic';
import './War.css';

/** From the second card leaving its pile until the higher one is told: the card's way, and a split second to look. */
const REVEAL_MS = 1000;

export default function War({ players, exit }: GameProps) {
  const known = useApp().knows('war');
  // The first two of the crew, until someone picks. The first one picked sits at the bottom.
  const [pair, setPair] = useState<string[] | null>(null);
  const [g, setG] = useState<Game | null>(null);
  const [asking, setAsking] = useState(false);
  // The battle whose outcome is shown: a moment after both cards are up.
  const [told, setTold] = useState<Game | null>(null);
  // Who has just laid three cards face down for a war.
  const [laid, setLaid] = useState<[boolean, boolean]>([false, false]);
  const two = pair ? pair.flatMap((id) => players.filter((p) => p.id === id)) : players.slice(0, 2);
  const open = g === told;
  usePlaying(!!g);
  useCrewButton(g ? null : 'crew');
  useResetButton(g && g.winner == null && g.battles > 0 ? () => setAsking(true) : null);
  useEffect(() => {
    if (!g?.done) return;
    const id = window.setTimeout(
      () => {
        setTold(g);
        if (g.winner != null) celebrate();
        else if (g.taker == null) sfx.boo();
        else sfx.pop();
      },
      reducedMotion() ? 400 : REVEAL_MS,
    );
    return () => window.clearTimeout(id);
  }, [g]);

  if (!g || two.length < 2) {
    return (
      <div className="bd">
        <PickTwo players={players} picked={two.map((p) => p.id)} onChange={setPair} random lead={!known && t('A duel for two. Put the phone between you: the top half is for the player opposite.')} />
        <div className="sticky-action">
          <BigButton size="xl" disabled={two.length < 2} onClick={() => setG(newWar())}>
            {two.length < 2 ? t('Pick two players') : t('Deal the cards')}
          </BigButton>
        </div>
      </div>
    );
  }

  if (g.winner != null && open) {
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

  const play = (next: Game) => {
    if (next === g) return;
    sfx.tick();
    const war = g.wars > 0;
    const turned = (s: Side) => !!next.face[s] && next.face[s] !== g.face[s];
    setLaid(([a, b]) => [turned(0) ? war : !g.done && a, turned(1) ? war : !g.done && b]);
    setG(next);
  };
  const half = (side: Side) => <Half g={g} open={open} laid={laid[side]} side={side} player={two[side]} onFlip={() => play(flip(g, side))} />;

  return (
    <div className="bd war">
      {half(1)}
      <p className="war-said center" aria-live="polite">
        {g.done && !open ? ' ' : said(g, two)}
      </p>
      {half(0)}
      <div className="sticky-action">
        <BigButton
          size="xl"
          variant="glass"
          onClick={() => play(flipBoth(g))}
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
            setLaid([false, false]);
            setG(newWar());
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

/** A card on its way from the pile to its place, turning over as it goes. */
function Drawn({ card }: { card: Card }) {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setUp(true), 60);
    return () => window.clearTimeout(id);
  }, []);
  return <PlayingCard card={card} faceUp={up} size="lg" />;
}

/** One player's half: their pile to tap and the card they flipped. The top half is turned to face the other side of the table. */
function Half({ g, open, laid, side, player, onFlip }: { g: Game; open: boolean; laid: boolean; side: Side; player: Player; onFlip: () => void }) {
  const can = canFlip(g, side);
  const card = g.face[side];
  const took = open && g.done && g.taker === side;
  // The cards won join the count once it is told who won them.
  const count = held(g, side) - (!open && g.taker === side ? g.stake : 0);
  return (
    <section className={`war-half${side === 1 ? ' far' : ''}${took ? ' took' : ''}`} aria-label={player.name}>
      <div className="war-who">
        <span className="bd-avatar xs" style={{ background: player.color }}>
          <Avatar name={player.name} color={player.color} photo={player.photo} />
        </span>
        <span className="war-name">{player.name}</span>
        <span className="war-count">{t('Cards: {n}', { n: count })}</span>
      </div>
      <div className="war-row">
        <button type="button" className={`war-pile${can ? ' ready' : ''}`} disabled={!can} onClick={onFlip} aria-label={t('Flip {name}’s card', { name: player.name })}>
          <PlayingCard faceUp={false} size="lg" />
        </button>
        <div className={`war-face${open && g.done && g.taker != null && !took ? ' beaten' : ''}`}>
          <span className="war-slot" aria-hidden="true" />
          {card && (
            <div key={`${card.value}${card.suit}`} className="war-cards">
              {laid && [0, 1, 2].map((i) => (
                <span key={i} className="war-down" style={{ '--i': i } as CSSProperties} aria-hidden="true">
                  <PlayingCard faceUp={false} size="lg" />
                </span>
              ))}
              <Drawn card={card} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
