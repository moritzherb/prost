import { useEffect, useState, type CSSProperties } from 'react';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import PlayingCard from '../../components/PlayingCard';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { cardName, rankLabel, type Card } from '../../lib/cards';
import { celebrate } from '../../lib/fx';
import { useHosted } from '../../net/hosted';
import { useApp } from '../../state/AppState';
import { sameCard } from '../hands/seats';
import { Connecting, HandRow, Lobby } from '../hands/Table';
import { apply, PILES, PLAYERS, viewFor, type Action, type View } from './logic';
import './SixStack.css';

const GAME = { apply, viewFor };

/** Six Stack: two players race at once, each on their own phone; the host phone holds the piles. */
export default function SixStack() {
  const { view, act, isHost, room, waiting } = useHosted('six', GAME);
  const known = useApp().knows('six-stack');
  if (!view) {
    if (!isHost && room.status !== 'open') return <Connecting emoji="🗂️" title={t('Six Stack')} />;
    return (
      <Lobby
        emoji="🗂️"
        title={t('Six Stack')}
        kicker={t('A race for two, one deck')}
        lead={!known && t('Each player on their own phone. Swap cards with the middle until all six of your piles are four of a kind.')}
        min={PLAYERS}
        max={PLAYERS}
        onDeal={(seats) => act({ k: 'start', seats })}
      />
    );
  }
  return <Table v={view} isHost={isHost} waiting={waiting} act={act} />;
}

/** A row of six piles: face down, or the value of a finished one. */
function Piles({ done, held, onPick, label }: { done: (number | null)[]; held?: number; onPick?: (i: number) => void; label: string }) {
  return (
    <div className="six-piles" role="group" aria-label={label}>
      {Array.from({ length: PILES }, (_, i) => {
        const v = done[i];
        const cls = `six-pile${v != null ? ' done' : ''}${held === i ? ' held' : ''}`;
        const text = v != null ? rankLabel(v) : '';
        return onPick && v == null && held !== i ? (
          <Tap key={i} className={cls} onClick={() => onPick(i)} ariaLabel={t('Pick up pile {n}', { n: i + 1 })}>
            {text}
          </Tap>
        ) : (
          <span key={i} className={cls} aria-label={v != null ? t('Pile {n}: four {v}', { n: i + 1, v: text }) : held === i ? t('Pile {n}, in your hand', { n: i + 1 }) : undefined}>
            {text}
          </span>
        );
      })}
    </div>
  );
}

function Table({ v, isHost, waiting, act }: { v: View; isHost: boolean; waiting: boolean; act: (a: Action) => void }) {
  const playing = v.me >= 0;
  const them = v.me === 0 ? 1 : 0;
  const [mine, setMine] = useState<Card | null>(null);
  const [theirs, setTheirs] = useState<Card | null>(null);
  const key = JSON.stringify([v.hand, v.middle]);
  // The other one swapped: a card you picked stays picked while it is still there.
  useEffect(() => {
    setMine((m) => (m && v.hand.some((c) => sameCard(c, m)) ? m : null));
    setTheirs((m) => (m && v.middle.some((c) => c && sameCard(c, m)) ? m : null));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the hand and the middle
  }, [key]);
  // A card from each side picked: swap them.
  useEffect(() => {
    if (!mine || !theirs || waiting) return;
    act({ k: 'swap', mine, theirs });
    setMine(null);
    setTheirs(null);
  }, [mine, theirs, waiting, act]);
  const won = v.winner === v.me;
  useEffect(() => {
    if (won) celebrate();
  }, [won]);
  const name = (i: number) => (i === v.me ? t('You') : (v.seats[i]?.name ?? ''));
  const finished = (s: number) => v.done[s]?.filter((x) => x != null).length ?? 0;

  if (v.phase === 'over') {
    return (
      <div className="bd six">
        <Finished game="six-stack" end winner={v.seats[v.winner!].id} />
        <div className="bd-head center">
          <span className="kicker">{t('Six Stack!')}</span>
          <h2 className="bd-title big">{won ? t('You win') : t('{name} wins', { name: name(v.winner!) })}</h2>
        </div>
        {v.seats.map((s, i) => (
          <div key={s.id} className="six-side">
            <span className="six-side-name">{t('{name}: {n} of 6', { name: name(i), n: finished(i) })}</span>
            <Piles done={v.done[i]} label={name(i)} />
          </div>
        ))}
        <EndActions again={isHost ? () => act({ k: 'again' }) : undefined} />
      </div>
    );
  }

  const others = playing ? [them] : [0, 1];
  return (
    <div className="bd six">
      {others.map((s) => (
        <div key={s} className="six-side" style={{ '--chip': v.seats[s].color } as CSSProperties}>
          <span className="six-side-name">{t('{name}: {n} of 6', { name: v.seats[s].name, n: finished(s) })}</span>
          <Piles done={v.done[s]} label={v.seats[s].name} />
        </div>
      ))}

      <div className="six-middle" role="group" aria-label={t('The middle')}>
        {v.middle.map((c, i) =>
          c ? (
            <Tap key={i} className={`six-mid${theirs && sameCard(theirs, c) ? ' on' : ''}`} disabled={!playing || waiting} onClick={() => setTheirs(theirs && sameCard(theirs, c) ? null : c)} ariaLabel={cardName(c)}>
              <PlayingCard card={c} size="md" />
            </Tap>
          ) : (
            <span key={i} className="six-mid">
              <PlayingCard card={{ value: 2, suit: 'spades' }} faceUp={false} size="md" />
            </span>
          ),
        )}
      </div>

      {playing && v.phase === 'ready' && (
        <div className="sticky-action">
          {v.ready[v.me] ? (
            <BigButton variant="glass" disabled>
              {t('Waiting for {name}…', { name: v.seats[them].name })}
            </BigButton>
          ) : (
            <BigButton size="xl" disabled={waiting} onClick={() => act({ k: 'ready' })}>
              {t('Ready')}
            </BigButton>
          )}
        </div>
      )}

      {playing && v.phase === 'play' && (
        <>
          <p className="hh-note" aria-live="polite">
            {mine || theirs ? t('Now the card to swap it with') : t('Swap a card of your pile with one from the middle')}
          </p>
          <HandRow cards={v.hand} picked={mine} onPick={waiting ? undefined : (c) => setMine(mine && sameCard(mine, c) ? null : c)} />
          <div className="six-side mine">
            <span className="six-side-name">{t('Your piles: {n} of 6 done', { n: finished(v.me) })}</span>
            <Piles done={v.done[v.me]} held={v.held} onPick={waiting ? undefined : (pile) => act({ k: 'hold', pile })} label={t('Your piles')} />
          </div>
        </>
      )}
    </div>
  );
}
