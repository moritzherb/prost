import { useEffect, type CSSProperties } from 'react';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import PlayingCard from '../../components/PlayingCard';
import { t } from '../../i18n';
import { celebrate } from '../../lib/fx';
import { useYourTurn } from '../../lib/turn';
import { useHosted } from '../../net/hosted';
import { useApp } from '../../state/AppState';
import { Connecting, HandRow, Lobby, Seats } from '../hands/Table';
import { apply, MAX_PLAYERS, MIN_PLAYERS, TARGET, total, viewFor, type Action, type Status, type View } from './logic';
import './TwentyOne.css';

const GAME = { apply, viewFor };

const statusText = (s: Status, cards: number) =>
  s === 'stay' ? t('Stays') : s === 'fold' ? t('Folded') : s === 'bust' ? t('Bust') : t('{n} cards', { n: cards });

/** 21: every player on their own phone; only the host phone holds the deck and the hands. */
export default function TwentyOne() {
  const { view, act, isHost, room, waiting } = useHosted('bj', GAME);
  const known = useApp().knows('twenty-one');
  if (!view) {
    if (!isHost && room.status !== 'open') return <Connecting emoji="🎰" title={t('21')} />;
    return (
      <Lobby
        emoji="🎰"
        title={t('21')}
        kicker={t('3 to 7 players, one deck')}
        lead={!known && t('Each player on their own phone. Closest to 21 wins the round; five round wins win the game.')}
        min={MIN_PLAYERS}
        max={MAX_PLAYERS}
        onDeal={(seats) => act({ k: 'start', seats })}
      />
    );
  }
  return <Table v={view} isHost={isHost} waiting={waiting} known={known} act={act} />;
}

function Table({ v, isHost, waiting, known, act }: { v: View; isHost: boolean; waiting: boolean; known: boolean; act: (a: Action) => void }) {
  const over = v.turn === -1;
  const myTurn = !over && v.turn === v.me;
  useYourTurn(myTurn);
  const won = !!v.winners?.includes(v.me);
  useEffect(() => {
    if (won) celebrate();
  }, [won, v.round]);
  const name = (i: number) => (i === v.me ? t('You') : (v.seats[i]?.name ?? ''));
  const iDeal = v.me === v.dealer;

  return (
    <div className="bd tw1">
      <Seats
        seats={v.seats}
        me={v.me}
        turn={v.turn}
        sub={(i) => (i === v.dealer && !over ? t('Dealer') : statusText(v.others[i].status, v.others[i].cards))}
        dim={(i) => v.others[i].status === 'fold' || v.others[i].status === 'bust'}
      />
      <div className="tw1-wins" aria-label={t('Round wins')}>
        {v.seats.map((s, i) => (
          <span key={s.id} className="tw1-win" style={{ '--chip': s.color } as CSSProperties}>
            {v.wins[i]}
          </span>
        ))}
      </div>

      {over ? (
        <RoundOver v={v} name={name} />
      ) : (
        <>
          <div className="bd-head center">
            <span className="kicker">{t('Round {round}', { round: v.round })}</span>
            <h2 className="bd-title">
              {myTurn ? t('Your move') : iDeal ? t('You deal this round') : t('{name}’s turn', { name: name(v.turn) })}
            </h2>
            {iDeal && !known && <p className="lead">{t('The dealer’s cards play by the rule: another card at 16 or less, none from 17.')}</p>}
          </div>
          {v.me >= 0 && (
            <>
              <HandRow cards={v.hand} />
              <p className="hh-note">{t('Your total: {n}', { n: total(v.hand) })}</p>
            </>
          )}
        </>
      )}

      {v.champions ? (
        <>
          <Finished game="twenty-one" end winner={v.champions.length === 1 ? v.seats[v.champions[0]].id : null} />
          <EndActions again={isHost ? () => act({ k: 'again' }) : undefined} />
        </>
      ) : over ? (
        v.me >= 0 && (
          <div className="sticky-action">
            <BigButton size="xl" onClick={() => act({ k: 'next' })} disabled={waiting}>
              {t('Next round →')}
            </BigButton>
          </div>
        )
      ) : (
        myTurn && (
          <div className="sticky-action hh-actions">
            <BigButton size="lg" variant="glass" disabled={waiting} onClick={() => act({ k: 'fold' })}>
              {t('Fold')}
            </BigButton>
            <BigButton size="lg" variant="light" disabled={waiting} onClick={() => act({ k: 'stay' })}>
              {t('Stay')}
            </BigButton>
            <BigButton size="lg" disabled={waiting} onClick={() => act({ k: 'hit' })}>
              {t('Card')}
            </BigButton>
          </div>
        )
      )}
    </div>
  );
}

function RoundOver({ v, name }: { v: View; name: (i: number) => string }) {
  const w = v.winners ?? [];
  const c = v.champions ?? [];
  const one = (i: number, mine: string, theirs: string) => (i === v.me ? t(mine) : t(theirs, { name: name(i) }));
  const title = c.length
    ? c.length === 1
      ? one(c[0], 'You win the game', '{name} wins the game')
      : t('{names} win the game', { names: c.map(name).join(', ') })
    : !w.length
      ? t('Nobody wins this round')
      : w.length === 1
        ? one(w[0], 'You win the round', '{name} wins the round')
        : t('{names} win the round', { names: w.map(name).join(', ') });
  return (
    <>
      <div className="bd-head center">
        <span className="kicker">{v.champions ? t('First to {n} round wins', { n: TARGET }) : t('Round {round}', { round: v.round })}</span>
        <h2 className="bd-title big">{title}</h2>
      </div>
      <ul className="tw1-results">
        {(v.shown ?? []).map((hand, i) => (
          <li key={v.seats[i].id} className={`tw1-result${w.includes(i) ? ' won' : ''}`}>
            <span className="tw1-result-name">
              {name(i)}
              {i === v.dealer && <span className="tw1-tag">{t('Dealer')}</span>}
            </span>
            <span className="tw1-result-cards">
              {hand.map((c, k) => (
                <PlayingCard key={k} card={c} size="sm" />
              ))}
            </span>
            <span className="tw1-result-total">{v.others[i].status === 'fold' ? t('Folded') : v.others[i].status === 'bust' ? t('Bust') : total(hand)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
