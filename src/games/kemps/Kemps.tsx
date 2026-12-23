import { useEffect, useState } from 'react';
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
import { Connecting, HandRow, Lobby, Seats } from '../hands/Table';
import { apply, partnerOf, PLAYERS, TARGET, teamOf, viewFor, type Action, type View } from './logic';
import './Kemps.css';

const GAME = { apply, viewFor };

/** Kemp's: two teams of two, everyone swapping at once on their own phone. */
export default function Kemps() {
  const { view, act, isHost, room, waiting } = useHosted('kemps', GAME);
  const known = useApp().knows('kemps');
  if (!view) {
    if (!isHost && room.status !== 'open') return <Connecting emoji="🤫" title={t('Kemp’s')} />;
    return (
      <Lobby
        emoji="🤫"
        title={t('Kemp’s')}
        kicker={t('Two teams, one secret signal')}
        lead={!known && t('Four players, each on their own phone. Players sitting opposite are a team: agree on a secret signal before you start.')}
        min={PLAYERS}
        max={PLAYERS}
        onDeal={(seats) => act({ k: 'start', seats })}
      />
    );
  }
  return <Table v={view} isHost={isHost} waiting={waiting} act={act} />;
}

function Table({ v, isHost, waiting, act }: { v: View; isHost: boolean; waiting: boolean; act: (a: Action) => void }) {
  const playing = v.me >= 0;
  const team = playing ? teamOf(v.me) : 0;
  const [mine, setMine] = useState<Card | null>(null);
  const [theirs, setTheirs] = useState<Card | null>(null);
  const key = JSON.stringify([v.hand, v.middle]);
  // Somebody swapped: a card you picked stays picked while it is still there.
  useEffect(() => {
    setMine((m) => (m && v.hand.some((c) => sameCard(c, m)) ? m : null));
    setTheirs((m) => (m && v.middle.some((c) => sameCard(c, m)) ? m : null));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the hand and the middle
  }, [key]);
  useEffect(() => {
    if (!mine || !theirs || waiting) return;
    act({ k: 'swap', mine, theirs });
    setMine(null);
    setTheirs(null);
  }, [mine, theirs, waiting, act]);
  const name = (i: number) => (i === v.me ? t('You') : (v.seats[i]?.name ?? ''));
  const teamName = (k: number) => t('{a} & {b}', { a: name(k), b: name(k + 2) });
  const scorer = v.last?.right ? teamOf(v.last.by) : null;
  const won = v.phase === 'over' && playing && scorer === team;
  useEffect(() => {
    if (won) celebrate();
  }, [won]);

  const score = (
    <div className="kemps-score" aria-label={t('Score')}>
      {[0, 1].map((k) => (
        <span key={k} className={`kemps-team${playing && k === team ? ' mine' : ''}`}>
          <span className="kemps-team-name">{teamName(k)}</span>
          <span className="kemps-team-pts">{t('{n} of {max}', { n: v.score[k], max: TARGET })}</span>
        </span>
      ))}
    </div>
  );

  const callText = (c: NonNullable<View['last']>) => {
    const p = { name: v.seats[c.by]?.name ?? '', on: v.seats[c.on]?.name ?? '', v: c.cards ? rankLabel(c.cards[0].value) : '' };
    // "You" can't just stand in for a name (German changes the word), so those cases have their own lines.
    const who = c.by === v.me ? 'you' : c.on === v.me ? 'onYou' : 'them';
    const lines = {
      kemps: {
        you: [t('You called Kemp’s on {on}: four {v}!', p), t('You called Kemp’s on {on}, but no.', p)],
        onYou: [t('{name} called Kemp’s on you: four {v}!', p), t('{name} called Kemp’s on you, but no.', p)],
        them: [t('{name} called Kemp’s on {on}: four {v}!', p), t('{name} called Kemp’s on {on}, but no.', p)],
      },
      steal: {
        you: [t('You stole from {on}: four {v}!', p), t('You tried to steal from {on}, but no.', p)],
        onYou: [t('{name} stole from you: four {v}!', p), t('{name} tried to steal from you, but no.', p)],
        them: [t('{name} stole from {on}: four {v}!', p), t('{name} tried to steal from {on}, but no.', p)],
      },
    };
    return lines[c.kind][who][c.right ? 0 : 1];
  };

  if (v.phase === 'over' || v.phase === 'point') {
    const over = v.phase === 'over';
    return (
      <div className="bd kemps">
        {over && <Finished game="kemps" end />}
        <div className="bd-head center">
          <span className="kicker">{over ? t('Game over') : t('Point!')}</span>
          <h2 className="bd-title big">{over ? (won ? t('Your team wins') : t('{team} win', { team: teamName(scorer ?? 0) })) : t('Point for {team}', { team: teamName(scorer ?? 0) })}</h2>
          {v.last && <p className="lead">{callText(v.last)}</p>}
        </div>
        {v.last?.cards && (
          <div className="kemps-middle" aria-label={t('The four of a kind')}>
            {v.last.cards.map((c, i) => (
              <PlayingCard key={i} card={c} size="md" />
            ))}
          </div>
        )}
        {score}
        {over ? (
          <EndActions again={isHost ? () => act({ k: 'again' }) : undefined} />
        ) : isHost ? (
          <div className="sticky-action">
            <BigButton size="xl" onClick={() => act({ k: 'next' })}>
              {t('Deal again')}
            </BigButton>
          </div>
        ) : (
          <p className="hh-note">{t('Waiting for the host…')}</p>
        )}
      </div>
    );
  }

  const partner = playing ? partnerOf(v.me) : -1;
  return (
    <div className="bd kemps">
      {score}
      <Seats seats={v.seats} me={v.me} turn={-1} sub={(i) => (v.passed[i] ? t('Passed') : i === partner ? t('Partner') : '')} />

      <div className="kemps-middle" role="group" aria-label={t('The middle')}>
        {v.middle.map((c, i) => (
          <Tap key={i} className={`kemps-mid${theirs && sameCard(theirs, c) ? ' on' : ''}`} disabled={!playing || waiting} onClick={() => setTheirs(theirs && sameCard(theirs, c) ? null : c)} ariaLabel={cardName(c)}>
            <PlayingCard card={c} size="md" />
          </Tap>
        ))}
      </div>

      {v.last && <p className="hh-note kemps-last" aria-live="polite">{callText(v.last)}</p>}

      {playing && (
        <>
          <p className="hh-note">{mine || theirs ? t('Now the card to swap it with') : t('Swap a card of yours with one from the middle')}</p>
          <HandRow cards={v.hand} picked={mine} onPick={waiting ? undefined : (c) => setMine(mine && sameCard(mine, c) ? null : c)} label={t('Your hand')} />
          <div className="kemps-steal" role="group" aria-label={t('Steal')}>
            {[0, 1, 2, 3]
              .filter((s) => teamOf(s) !== team)
              .map((s) => (
                <BigButton key={s} variant="glass" disabled={waiting} onClick={() => act({ k: 'steal', on: s })}>
                  {t('Steal from {name}', { name: name(s) })}
                </BigButton>
              ))}
          </div>
          <div className="sticky-action kemps-actions">
            <BigButton variant="glass" disabled={waiting || v.passed[v.me]} onClick={() => act({ k: 'pass' })}>
              {v.passed[v.me] ? t('Passed') : t('Nothing to swap')}
            </BigButton>
            <BigButton size="xl" disabled={waiting} onClick={() => act({ k: 'kemps' })}>
              {t('Kemp’s!')}
            </BigButton>
          </div>
        </>
      )}
    </div>
  );
}
