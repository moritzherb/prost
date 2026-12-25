import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import Alert from '../../components/Alert';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import { t, tx } from '../../i18n';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { pick } from '../../lib/random';
import { useHosted } from '../../net/hosted';
import { useRoom } from '../../net/RoomProvider';
import type { Seat } from '../hands/seats';
import { Connecting, Lobby, Seats } from '../hands/Table';
import { apply, MAX_NAME, MAX_PLAYERS, MIN_PLAYERS, tidy, viewFor, type Action, type View } from './logic';
import './WhoAmI.css';

const GAME = { apply, viewFor };

const EXAMPLES = [
  tx('e.g. Cleopatra'),
  tx('e.g. Sherlock Holmes'),
  tx('e.g. Albert Einstein'),
  tx('e.g. Snow White'),
  tx('e.g. Santa Claus'),
  tx('e.g. The Mona Lisa'),
  tx('e.g. Napoleon'),
  tx('e.g. Dracula'),
  tx('e.g. Robin Hood'),
  tx('e.g. Mozart'),
  tx('e.g. Your own grandma'),
  tx('e.g. The neighbour’s cat'),
];
let last = '';
const example = () => (last = pick(EXAMPLES.filter((x) => x !== last)));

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
  const [eg] = useState(example);
  const sent = v.mine != null && tidy(name) === v.mine;
  const send = () => {
    if (!tidy(name) || sent || waiting) return;
    buzz(10);
    act({ k: 'write', name });
  };
  return (
    // Nothing moves while someone types (data-still, lib/keyboard.ts); the note only when a keyboard would lie on it (data-lift).
    <div className="bd who who-write" data-still>
      <div className="who-ask" data-lift>
        <h2 className="bd-title big">{to ? t('Who is {name}?', { name: to.name }) : t('Everyone is writing a name')}</h2>
        {to && (
          <Head seat={to}>
            <input
              value={name}
              maxLength={MAX_NAME}
              enterKeyHint="done"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              autoCapitalize="words"
              aria-label={t('A name for {name}', { name: to.name })}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && send()}
            />
            {!name && <span className="who-eg">{t(eg)}</span>}
          </Head>
        )}
      </div>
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
      {over && (
        <div className="bd-head center">
          <h2 className="bd-title big">{t('Who was who')}</h2>
        </div>
      )}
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
          {/* The same buttons before and after, so the names over them stay where they are. */}
          {playing && (
            <BigButton size="xl" variant={guessed ? 'glass' : undefined} disabled={guessed || waiting} onClick={() => setAsk('mine')}>
              {guessed ? t('Waiting for the others…') : t('I guessed it')}
            </BigButton>
          )}
          {isHost && (
            <BigButton variant="glass" onClick={() => setAsk('all')}>
              {t('Show all names')}
            </BigButton>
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
