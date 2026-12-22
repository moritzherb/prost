import { useEffect, useState } from 'react';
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
import { sameCard } from '../hands/seats';
import { Connecting, HandRow, Lobby, Seats, sortHand } from '../hands/Table';
import { apply, captures, legal, MAX_PLAYERS, MIN_PLAYERS, viewFor, type Action, type View } from './logic';
import './Elevens.css';

const GAME = { apply, viewFor };

/** Elevens: every player on their own phone; only the host phone holds the deck and the hands. */
export default function Elevens() {
  const { view, act, isHost, room, waiting } = useHosted('el', GAME);
  const known = useApp().knows('elevens');
  if (!view) {
    if (!isHost && room.status !== 'open') return <Connecting emoji="🃏" title={t('Elevens')} />;
    return (
      <Lobby
        emoji="🃏"
        title={t('Elevens')}
        kicker={t('2 to 5 players, one deck')}
        lead={!known && t('Each player on their own phone. Take cards that add up to 11; most cards wins.')}
        min={MIN_PLAYERS}
        max={MAX_PLAYERS}
        onDeal={(seats) => act({ k: 'start', seats })}
      />
    );
  }
  return <Table v={view} isHost={isHost} waiting={waiting} act={act} />;
}

function Table({ v, isHost, waiting, act }: { v: View; isHost: boolean; waiting: boolean; act: (a: Action) => void }) {
  const over = !!v.winners;
  const myTurn = !over && v.turn === v.me;
  useYourTurn(myTurn);
  const [card, setCard] = useState<Card | null>(null);
  const [take, setTake] = useState<Card[]>([]);
  // Someone moved: start again with nothing picked.
  const key = JSON.stringify([v.hand, v.middle, v.turn]);
  useEffect(() => {
    setCard(null);
    setTake([]);
  }, [key]);
  const won = !!v.winners?.includes(v.me);
  useEffect(() => {
    if (won) celebrate();
  }, [won]);
  const name = (i: number) => (i === v.me ? t('You') : (v.seats[i]?.name ?? ''));

  const pick = (c: Card) => {
    if (card && sameCard(card, c)) return setCard(null);
    setCard(c);
    // The one way this card can take something is picked for the player; with more, they choose.
    const ways = captures(v.middle, c);
    setTake(c.value === 11 ? v.middle : ways.length === 1 ? ways[0] : []);
  };
  const toggle = (m: Card) => setTake((x) => (x.some((y) => sameCard(y, m)) ? x.filter((y) => !sameCard(y, m)) : [...x, m]));
  const ok = !!card && legal(v.middle, card, take);
  const last = v.last;
  const lastText = last
    ? last.took.length || last.card.value === 11
      ? last.by === v.me
        ? t('You played {card} and took {n}.', { card: cardName(last.card), n: last.took.length + 1 })
        : t('{name} played {card} and took {n}.', { name: name(last.by), card: cardName(last.card), n: last.took.length + 1 })
      : last.by === v.me
        ? t('You laid down {card}.', { card: cardName(last.card) })
        : t('{name} laid down {card}.', { name: name(last.by), card: cardName(last.card) })
    : '';

  if (over) {
    const w = v.winners!;
    return (
      <div className="bd el">
        <Finished game="elevens" end winner={w.length === 1 ? v.seats[w[0]].id : null} />
        <div className="bd-head center">
          <span className="kicker">{t('Most cards wins')}</span>
          <h2 className="bd-title big">{w.length !== 1 ? t('{names} win', { names: w.map(name).join(', ') }) : w[0] === v.me ? t('You win') : t('{name} wins', { name: name(w[0]) })}</h2>
        </div>
        <ul className="el-results">
          {v.seats.map((s, i) => (
            <li key={s.id} className={w.includes(i) ? 'won' : ''}>
              <span>{name(i)}</span>
              <strong>{t('{n} cards', { n: v.taken[i] })}</strong>
            </li>
          ))}
        </ul>
        <EndActions again={isHost ? () => act({ k: 'again' }) : undefined} />
      </div>
    );
  }

  return (
    <div className="bd el">
      <Seats seats={v.seats} me={v.me} turn={v.turn} sub={(i) => t('{n} taken', { n: v.taken[i] })} />
      <p className="hh-note" aria-live="polite">
        {lastText}
      </p>
      <section className="el-middle" aria-label={t('The middle')}>
        {v.middle.length ? (
          v.middle.map((m) => {
            const on = take.some((x) => sameCard(x, m));
            return (
              <Tap key={`${m.value}${m.suit}`} className={`el-card${on ? ' on' : ''}`} disabled={!myTurn || !card || card.value === 11} onClick={() => toggle(m)} ariaLabel={cardName(m)}>
                <PlayingCard card={m} size="md" />
              </Tap>
            );
          })
        ) : (
          <p className="el-empty">{t('The middle is empty')}</p>
        )}
      </section>
      <p className="hh-note">{t('Cards left in the deck: {n}', { n: v.deck })}</p>
      <div className="bd-head center">
        <h2 className="bd-title">{myTurn ? (card ? t('Pick what it takes') : t('Your turn: pick a card')) : t('{name}’s turn', { name: name(v.turn) })}</h2>
      </div>
      {v.me >= 0 && <HandRow cards={sortHand(v.hand, true)} picked={card} onPick={myTurn ? pick : undefined} />}
      {myTurn && card && (
        <div className="sticky-action">
          <BigButton size="xl" disabled={!ok || waiting} onClick={() => act({ k: 'play', card, take })}>
            {card.value === 11 ? t('Sweep the middle') : take.length ? t('Take {n}', { n: take.length }) : t('Lay it down')}
          </BigButton>
        </div>
      )}
    </div>
  );
}
