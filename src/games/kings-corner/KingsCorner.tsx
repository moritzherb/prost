import { useEffect, useState, type CSSProperties } from 'react';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import PlayingCard from '../../components/PlayingCard';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { cardName, type Card } from '../../lib/cards';
import { celebrate } from '../../lib/fx';
import { useYourTurn } from '../../lib/turn';
import { useHosted } from '../../net/hosted';
import { useApp } from '../../state/AppState';
import { Connecting, HandRow, Lobby, Seats, sortHand } from '../hands/Table';
import { apply, MAX_PLAYERS, MIN_PLAYERS, movesFor, placesFor, SIDES, viewFor, type Action, type View } from './logic';
import './KingsCorner.css';

const GAME = { apply, viewFor };

/** Where each pile sits on the 3 × 3 table: the sides N, E, S, W, then the corners clockwise from the top left. */
const AREA = ['1 / 2', '2 / 3', '3 / 2', '2 / 1', '1 / 1', '1 / 3', '3 / 3', '3 / 1'];

/** King's Corner: every player on their own phone; only the host phone holds the deck and the hands. */
export default function KingsCorner() {
  const { view, act, isHost, room, waiting } = useHosted('kc', GAME);
  const known = useApp().knows('kings-corner');
  if (!view) {
    if (!isHost && room.status !== 'open') return <Connecting game="kings-corner" />;
    return (
      <Lobby
        game="kings-corner"
        kicker={t('2 to 4 players, one deck')}
        lead={!known && t('Each player on their own phone. Build down in alternating colours; first with an empty hand wins.')}
        min={MIN_PLAYERS}
        max={MAX_PLAYERS}
        onDeal={(seats) => act({ k: 'start', seats })}
      />
    );
  }
  return <Table v={view} isHost={isHost} waiting={waiting} act={act} />;
}

function Table({ v, isHost, waiting, act }: { v: View; isHost: boolean; waiting: boolean; act: (a: Action) => void }) {
  const over = v.winner != null;
  const myTurn = !over && v.turn === v.me;
  useYourTurn(myTurn);
  const [card, setCard] = useState<Card | null>(null);
  const [from, setFrom] = useState<number | null>(null);
  const key = JSON.stringify([v.hand, v.piles, v.turn]);
  useEffect(() => {
    setCard(null);
    setFrom(null);
  }, [key]);
  const won = v.winner === v.me;
  useEffect(() => {
    if (won) celebrate();
  }, [won]);
  const name = (i: number) => (i === v.me ? t('You') : (v.seats[i]?.name ?? ''));
  const targets = myTurn ? (card ? placesFor(v.piles, card) : from != null ? movesFor(v.piles, from) : []) : [];

  const tapPile = (i: number) => {
    if (!myTurn) return;
    if (card) return targets.includes(i) ? act({ k: 'play', card, pile: i }) : undefined;
    if (from != null) {
      if (targets.includes(i)) return act({ k: 'move', from, to: i });
      return setFrom(from === i || !movesFor(v.piles, i).length ? null : i);
    }
    if (movesFor(v.piles, i).length) setFrom(i);
  };

  const hint = !myTurn
    ? t('{name}’s turn', { name: name(v.turn) })
    : card
      ? targets.length
        ? t('Tap a pile for {card}', { card: cardName(card) })
        : t('{card} fits nowhere right now', { card: cardName(card) })
      : from != null
        ? t('Tap the pile to move it onto')
        : t('Your turn');

  return (
    <div className="bd kc2">
      {over && <Finished game="kings-corner" end winner={v.seats[v.winner!].id} />}
      <Seats seats={v.seats} me={v.me} turn={over ? -1 : v.turn} sub={(i) => t('{n} cards', { n: v.cards[i] })} />
      {over && (
        <div className="bd-head center">
          <span className="kicker">{t('Out of cards')}</span>
          <h2 className="bd-title big">{won ? t('You win') : t('{name} wins', { name: name(v.winner!) })}</h2>
        </div>
      )}
      <div className="kc2-board" role="group" aria-label={t('The table')}>
        {v.piles.map((p, i) => {
          const top = p.at(-1);
          const corner = i >= SIDES;
          return (
            <Tap
              key={i}
              className={`kc2-pile${corner ? ' corner' : ''}${targets.includes(i) ? ' target' : ''}${from === i ? ' from' : ''}`}
              style={{ gridArea: AREA[i] } as CSSProperties}
              disabled={!myTurn}
              onClick={() => tapPile(i)}
              ariaLabel={top ? (p.length > 1 ? t('{top} on {bottom}', { top: cardName(top), bottom: cardName(p[0]) }) : cardName(top)) : corner ? t('Empty corner') : t('Empty space')}
            >
              {p.length > 1 && (
                <span className="kc2-under">
                  <PlayingCard card={p[0]} size="sm" />
                </span>
              )}
              {top ? <PlayingCard card={top} size="sm" /> : <span className="kc2-empty">{corner ? 'K' : ''}</span>}
            </Tap>
          );
        })}
        <span className="kc2-deck" style={{ gridArea: '2 / 2' }}>
          {v.deck > 0 ? (
            <span className="kc2-deck-card">
              <PlayingCard faceUp={false} size="sm" />
              <span className="sol-pile-n">{v.deck}</span>
            </span>
          ) : (
            <span className="kc2-empty" aria-label={t('Deck’s empty')} />
          )}
        </span>
      </div>
      {!over && (
        <p className={`cc-status${myTurn ? ' mine' : ''}`} aria-live="polite">
          {hint}
        </p>
      )}
      {v.me >= 0 && !over && (
        <HandRow
          cards={sortHand(v.hand, true)}
          picked={card}
          onPick={
            myTurn
              ? (c) => {
                  setFrom(null);
                  setCard(card && card.value === c.value && card.suit === c.suit ? null : c);
                }
              : undefined
          }
          dim={(c) => myTurn && !placesFor(v.piles, c).length}
        />
      )}
      {over ? (
        <EndActions again={isHost ? () => act({ k: 'again' }) : undefined} />
      ) : (
        myTurn && (
          <div className="sticky-action">
            <BigButton size="xl" variant="light" disabled={waiting} onClick={() => act({ k: 'end' })}>
              {t('End my turn')}
            </BigButton>
          </div>
        )
      )}
    </div>
  );
}
