import { useEffect, useState, type CSSProperties } from 'react';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import PlayingCard from '../../components/PlayingCard';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { cardName } from '../../lib/cards';
import { celebrate } from '../../lib/fx';
import { useHosted } from '../../net/hosted';
import { useApp } from '../../state/AppState';
import { Connecting, HandRow, Lobby, Seats } from '../hands/Table';
import { apply, isFour, MAX_PLAYERS, MIN_PLAYERS, viewFor, WORD, type Action, type Mode, type View } from './logic';
import './Spoons.css';

const GAME = { apply, viewFor };

/** Spoons: everyone passes at once on their own phone; the host phone holds the deck and spoons. */
export default function Spoons() {
  const { view, act, isHost, room, waiting } = useHosted('spn', GAME);
  const known = useApp().knows('spoons');
  const [mode, setMode] = useState<Mode>('letters');
  if (!view) {
    if (!isHost && room.status !== 'open') return <Connecting emoji="🥄" title={t('Spoons')} />;
    return (
      <Lobby
        emoji="🥄"
        title={t('Spoons')}
        kicker={t('Pass fast, grab faster')}
        lead={!known && t('Each player on their own phone. Pass cards on until you hold four of a kind, then grab a spoon. Whoever ends up without one gets a letter.')}
        min={MIN_PLAYERS}
        max={MAX_PLAYERS}
        onDeal={(seats) => act({ k: 'start', seats, mode })}
      >
        <h3 className="section-title no-fold">{t('Without a spoon')}</h3>
        <div className="nf-opt" role="radiogroup" aria-label={t('Without a spoon')}>
          {(['letters', 'out'] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} className={`nf-pill${mode === m ? ' on' : ''}`} onClick={() => setMode(m)}>
              {m === 'letters' ? t('A letter') : t('You’re out')}
            </button>
          ))}
        </div>
        <p className="nf-opt-note on">{mode === 'letters' ? t('Six letters, S-P-O-O-N-S, and you lose.') : t('Elimination: one spoon fewer every round. The last player in wins.')}</p>
      </Lobby>
    );
  }
  return <Table v={view} isHost={isHost} waiting={waiting} act={act} />;
}

// The word has six letters in both languages (SPOONS, LÖFFEL), the same as WORD.
const spelled = (n: number) => [...t('SPOONS')].slice(0, Math.min(n, WORD.length)).join('');

function Table({ v, isHost, waiting, act }: { v: View; isHost: boolean; waiting: boolean; act: (a: Action) => void }) {
  const playing = v.me >= 0 && !v.out[v.me];
  const name = (i: number) => (i === v.me ? t('You') : (v.seats[i]?.name ?? ''));
  const mine = v.spoons.includes(v.me);
  const first = v.spoons.every((s) => s === null);
  const four = isFour(v.hand);
  const canGrab = playing && v.phase === 'play' && !mine && !waiting && (!first || four);
  const sub = (i: number) => (v.out[i] ? t('Out') : v.mode === 'letters' ? spelled(v.letters[i]) || '–' : v.spoons.includes(i) ? '🥄' : '');
  const won = v.phase === 'over' && (v.mode === 'out' ? v.winner === v.me : v.me >= 0 && v.loser !== v.me);
  useEffect(() => {
    if (won) celebrate();
  }, [won]);

  if (v.phase === 'over') {
    const title =
      v.mode === 'out'
        ? v.winner === v.me
          ? t('You win')
          : t('{name} wins', { name: name(v.winner!) })
        : v.loser === v.me
          ? t('You spelled SPOONS')
          : t('{name} spelled SPOONS', { name: name(v.loser!) });
    return (
      <div className="bd spn">
        <Finished game="spoons" end winner={v.winner != null ? v.seats[v.winner].id : null} />
        <div className="bd-head center">
          <span className="kicker">{t('Spoons!')}</span>
          <h2 className="bd-title big">{title}</h2>
        </div>
        <Seats seats={v.seats} me={v.me} turn={-1} sub={sub} dim={(i) => v.out[i] || i === v.loser} />
        <EndActions again={isHost ? () => act({ k: 'again' }) : undefined} />
      </div>
    );
  }

  return (
    <div className="bd spn">
      <Seats seats={v.seats} me={v.me} turn={-1} sub={sub} dim={(i) => v.out[i]} />

      <div className="spn-spoons" role="group" aria-label={t('Spoons')}>
        {v.spoons.map((s, i) =>
          s === null ? (
            <Tap key={i} className="spn-spoon" disabled={!canGrab} onClick={() => act({ k: 'grab' })} ariaLabel={t('Grab a spoon')}>
              🥄
            </Tap>
          ) : (
            <span key={i} className="spn-spoon taken" style={{ '--chip': v.seats[s].color } as CSSProperties} aria-label={t('{name} has a spoon', { name: name(s) })}>
              {name(s).slice(0, 1)}
            </span>
          ),
        )}
      </div>

      {v.phase === 'round' && (
        <div className="spn-result" aria-live="polite">
          <h2 className="bd-title">{v.loser === v.me ? t('No spoon for you') : t('No spoon for {name}', { name: name(v.loser!) })}</h2>
          <p className="lead">{v.mode === 'out' ? (v.loser === v.me ? t('You’re out.') : t('{name} is out.', { name: name(v.loser!) })) : t('{name}: {letters}', { name: name(v.loser!), letters: spelled(v.letters[v.loser!]) })}</p>
          {isHost ? (
            <div className="sticky-action">
              <BigButton size="xl" onClick={() => act({ k: 'next' })}>
                {t('Next round')}
              </BigButton>
            </div>
          ) : (
            <p className="hh-note">{t('Waiting for the host…')}</p>
          )}
        </div>
      )}

      {v.phase === 'play' && playing && (
        <>
          <p className="hh-note" aria-live="polite">
            {mine
              ? t('You have a spoon. Keep passing until the round ends.')
              : four
                ? t('Four of a kind! Grab a spoon.')
                : !first
                  ? t('A spoon is gone. Grab one!')
                  : v.incoming
                    ? t('Tap a card to pass it on')
                    : t('Waiting for a card…')}
          </p>
          <div className="spn-incoming">
            {v.incoming ? (
              <Tap className="spn-new" disabled={waiting} onClick={() => act({ k: 'pass', card: v.incoming! })} ariaLabel={t('Pass on {card}', { card: cardName(v.incoming) })}>
                <PlayingCard card={v.incoming} size="md" />
              </Tap>
            ) : (
              <span className="spn-new empty" />
            )}
            <span className="spn-new-label">{v.me === v.dealer ? t('From the deck') : t('Passed to you')}</span>
          </div>
          <HandRow cards={v.hand} onPick={v.incoming && !waiting ? (card) => act({ k: 'pass', card }) : undefined} label={t('Your hand')} />
        </>
      )}
      {v.phase === 'play' && !playing && <p className="hh-note">{v.me >= 0 ? t('You’re out. Watch the others.') : t('You’re watching.')}</p>}
    </div>
  );
}
