import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import Alert from '../../components/Alert';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import { t } from '../../i18n';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { useHosted } from '../../net/hosted';
import { useRoom } from '../../net/RoomProvider';
import { useApp } from '../../state/AppState';
import type { Seat } from '../hands/seats';
import { Connecting, Lobby, Seats } from '../hands/Table';
import { apply, MAX_NAME, MAX_PLAYERS, MIN_PLAYERS, tidy, viewFor, type Action, type View } from './logic';
import './WhoAmI.css';

const GAME = { apply, viewFor };

/** Who am I?: everyone writes a name for someone else, and sees every name but their own. */
export default function WhoAmI() {
  const { view, act, isHost, room, waiting } = useHosted('who', GAME);
  if (!view) {
    if (!isHost && room.status !== 'open') return <Connecting game="who-am-i" />;
    return <Lobby game="who-am-i" kicker={t('{a} to {b} players', { a: MIN_PLAYERS, b: MAX_PLAYERS })} lead={false} min={MIN_PLAYERS} max={MAX_PLAYERS} start={t('Start the game')} onDeal={(seats) => act({ k: 'start', seats })} />;
  }
  return view.phase === 'write' ? <Write v={view} act={act} waiting={waiting} /> : <Names v={view} act={act} isHost={isHost} waiting={waiting} />;
}

/** A player with a note on their forehead; `children` is what it says. */
function Head({ seat, name, guessed, children }: { seat: Seat; name?: string; guessed?: boolean; children: ReactNode }) {
  const longest = typeof children === 'string' ? Math.max(...children.split(' ').map((w) => w.length)) : 1;
  const photo = useRoom().members.find((m) => m.id === seat.id)?.photo;
  return (
    <div className="who-head">
      <span className="who-face">
        <Avatar name={seat.name} color={seat.color} photo={photo} />
        {guessed && (
          <span className="who-tick" role="img" aria-label={t('Guessed it')}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        )}
      </span>
      <span className="who-note" style={{ '--long': longest } as CSSProperties}>
        {children}
      </span>
      {name && <span className="who-name">{name}</span>}
    </div>
  );
}

function Write({ v, act, waiting }: { v: View; act: (a: Action) => void; waiting: boolean }) {
  const to = v.seats[v.writesFor] as Seat | undefined;
  const [name, setName] = useState(v.mine ?? '');
  const sent = v.mine != null && tidy(name) === v.mine;
  const send = () => {
    if (!tidy(name) || sent || waiting) return;
    buzz(10);
    act({ k: 'write', name });
  };
  return (
    // Nothing moves while someone types (data-still, lib/keyboard.ts).
    <div className="bd who who-write" data-still>
      <div className="bd-head center">
        <h2 className="bd-title big">{to ? t('Who is {name}?', { name: to.name }) : t('Everyone is writing a name')}</h2>
      </div>
      {to && (
        <Head seat={to}>
          <input
            value={name}
            maxLength={MAX_NAME}
            enterKeyHint="done"
            autoComplete="off"
            autoCapitalize="words"
            aria-label={t('A name for {name}', { name: to.name })}
            placeholder={t('Somebody all of you know')}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && send()}
          />
        </Head>
      )}
      <Seats seats={v.seats} me={v.me} turn={-1} sub={(i) => (v.wrote[i] ? t('Done') : t('Writing…'))} />
      {to && (
        <div className="sticky-action">
          <BigButton size="xl" variant={sent ? 'glass' : undefined} disabled={sent || waiting || !tidy(name)} onClick={send}>
            {sent ? t('Waiting for the others…') : t('Done')}
          </BigButton>
        </div>
      )}
    </div>
  );
}

/** Everyone with their note; this phone's own player reads "?" until they've guessed it. */
function Names({ v, act, isHost, waiting }: { v: View; act: (a: Action) => void; isHost: boolean; waiting: boolean }) {
  const known = useApp().knows('who-am-i');
  const [ask, setAsk] = useState<'mine' | 'all' | null>(null);
  const over = v.phase === 'over';
  const playing = v.me >= 0;
  const guessed = playing && v.guessed[v.me];
  // The names are here: whoever put their phone down while the others wrote hears it.
  useEffect(() => {
    buzz(30);
    sfx.open();
  }, []);
  const order = v.seats.map((_, i) => i).sort((a, b) => Number(b === v.me) - Number(a === v.me));
  return (
    <div className="bd who">
      <div className="bd-head center">
        <h2 className="bd-title big">{over ? t('Who was who') : t('Who am I?')}</h2>
        {!over && !known && <p className="lead">{t('Take turns asking questions that can be answered with yes or no.')}</p>}
      </div>
      <div className="who-heads">
        {order.map((i) => (
          <Head key={v.seats[i].id} seat={v.seats[i]} name={i === v.me ? t('You') : v.seats[i].name} guessed={v.guessed[i]}>
            {v.names[i] ?? '?'}
          </Head>
        ))}
      </div>
      {over ? (
        <>
          <Finished game="who-am-i" end />
          <EndActions again={isHost ? () => act({ k: 'again' }) : undefined} />
        </>
      ) : (
        <div className="sticky-action stack">
          {playing && !guessed && (
            <BigButton size="xl" disabled={waiting} onClick={() => setAsk('mine')}>
              {t('I guessed it')}
            </BigButton>
          )}
          {isHost ? (
            <BigButton variant="glass" onClick={() => setAsk('all')}>
              {t('Show all names')}
            </BigButton>
          ) : (
            guessed && <p className="lead center">{t('Waiting for the others…')}</p>
          )}
        </div>
      )}
      {ask && !over && !(ask === 'mine' && guessed) && (
        <Alert
          title={ask === 'mine' ? t('Show your name?') : t('Show all names?')}
          text={ask === 'mine' ? t('Only when you have said it out loud and it was right.') : t('That ends the round for everyone.')}
          action={ask === 'mine' ? t('Show my name') : t('Show all names')}
          onCancel={() => setAsk(null)}
          onConfirm={() => {
            setAsk(null);
            if (ask === 'mine') celebrate();
            act({ k: ask === 'mine' ? 'guessed' : 'show' });
          }}
        />
      )}
    </div>
  );
}
