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
import { Connecting, HandRow, Lobby, Seats } from '../hands/Table';
import { apply, ginDiscards, MAX_PLAYERS, MIN_PLAYERS, viewFor, type Action, type View } from './logic';
import './Gin.css';

const GAME = { apply, viewFor };

/** Suit by suit, then by value: runs sit together. */
const bySuit = (cards: Card[]) => [...cards].sort((a, b) => a.suit.localeCompare(b.suit) || a.value - b.value);
/** By value: sets sit together. */
const byValue = (cards: Card[]) => [...cards].sort((a, b) => a.value - b.value || a.suit.localeCompare(b.suit));

/** Gin: every player on their own phone; only the host phone holds the stock and the hands. */
export default function Gin() {
  const { view, act, isHost, room, waiting } = useHosted('gin', GAME);
  const known = useApp().knows('gin');
  if (!view) {
    if (!isHost && room.status !== 'open') return <Connecting emoji="🍸" title={t('Gin')} />;
    return (
      <Lobby
        emoji="🍸"
        title={t('Gin')}
        kicker={t('2 to 6 players, one deck')}
        lead={!known && t('Each player on their own phone. Draw one, discard one; lay all seven down in melds to win.')}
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
  const [sort, setSort] = useState<'suit' | 'value'>('suit');
  const key = JSON.stringify([v.hand, v.turn, v.drawn]);
  useEffect(() => setCard(null), [key]);
  const won = v.winner === v.me;
  useEffect(() => {
    if (won) celebrate();
  }, [won]);
  const name = (i: number) => (i === v.me ? t('You') : (v.seats[i]?.name ?? ''));
  const outWith = myTurn && v.drawn ? ginDiscards(v.hand) : [];
  const canGin = !!card && outWith.some((c) => sameCard(c, card));
  const canDrawStock = v.stock > 0 || v.discards > 1;

  const hint = !myTurn
    ? t('{name}’s turn', { name: name(v.turn) })
    : !v.drawn
      ? t('Your turn: take a card from the stock or the discard pile')
      : outWith.length
        ? t('You can go out: discard {card}', { card: cardName(outWith[0]) })
        : t('Pick a card to discard');

  if (over) {
    return (
      <div className="bd gin">
        <Finished game="gin" end winner={v.seats[v.winner!].id} />
        <div className="bd-head center">
          <span className="kicker">{t('Gin!')}</span>
          <h2 className="bd-title big">{won ? t('You win') : t('{name} wins', { name: name(v.winner!) })}</h2>
        </div>
        <div className="gin-melds">
          {(v.melds ?? []).map((m, i) => (
            <div key={i} className="gin-meld">
              {m.map((c) => (
                <PlayingCard key={`${c.value}${c.suit}`} card={c} size="sm" />
              ))}
            </div>
          ))}
        </div>
        <EndActions again={isHost ? () => act({ k: 'again' }) : undefined} />
      </div>
    );
  }

  return (
    <div className="bd gin">
      <Seats seats={v.seats} me={v.me} turn={v.turn} sub={(i) => t('{n} cards', { n: v.cards[i] })} />
      <div className="gin-piles">
        <Tap className="gin-pile" disabled={!myTurn || v.drawn || !canDrawStock || waiting} onClick={() => act({ k: 'draw', from: 'stock' })} ariaLabel={t('Stock: {n} cards', { n: v.stock })}>
          <PlayingCard faceUp={false} size="md" />
          <span className="gin-pile-label">{t('Stock: {n}', { n: v.stock })}</span>
        </Tap>
        <Tap className="gin-pile" disabled={!myTurn || v.drawn || !v.top || waiting} onClick={() => act({ k: 'draw', from: 'discard' })} ariaLabel={v.top ? t('Discard pile: {card}', { card: cardName(v.top) }) : t('Discard pile: empty')}>
          {v.top ? <PlayingCard card={v.top} size="md" /> : <span className="gin-none" />}
          <span className="gin-pile-label">{t('Discard pile')}</span>
        </Tap>
      </div>
      <p className="hh-note" aria-live="polite">
        {hint}
      </p>
      {v.me >= 0 && (
        <>
          <HandRow cards={sort === 'suit' ? bySuit(v.hand) : byValue(v.hand)} picked={card} onPick={myTurn && v.drawn ? (c) => setCard(card && sameCard(card, c) ? null : c) : undefined} />
          <div className="nf-opt pt-setting gin-sort" role="radiogroup" aria-label={t('Sort')}>
            {(['suit', 'value'] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={sort === s} className={`nf-pill${sort === s ? ' on' : ''}`} onClick={() => setSort(s)}>
                {s === 'suit' ? t('By suit') : t('By value')}
              </button>
            ))}
          </div>
        </>
      )}
      {myTurn && v.drawn && (
        <div className="sticky-action hh-actions">
          <BigButton size="lg" variant="light" disabled={!card || waiting} onClick={() => card && act({ k: 'discard', card })}>
            {t('Discard')}
          </BigButton>
          {canGin && (
            <BigButton size="lg" disabled={waiting} onClick={() => card && act({ k: 'gin', card })}>
              {t('Gin!')}
            </BigButton>
          )}
        </div>
      )}
    </div>
  );
}
