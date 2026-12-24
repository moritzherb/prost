import { useEffect, useState, type CSSProperties } from 'react';
import { GameGlyph } from '../home/AppIcon';
import Avatar from '../components/Avatar';
import BigButton from '../components/BigButton';
import { CloseIcon, RowIcon } from '../components/Icons';
import QrCode from '../components/QrCode';
import Tap from '../components/Tap';
import TopBar from '../components/TopBar';
import { loadGame } from '../games/lazy';
import { findGame, onlineGames } from '../games/registry';
import { t } from '../i18n';
import { buzz, sfx } from '../lib/fx';
import { unfill } from '../lib/noAutofill';
import { backTo, joinLink, navigate, paths } from '../lib/router';
import { useProfile } from '../net/profile';
import { normalizeCode } from '../net/protocol';
import { useRoom } from '../net/RoomProvider';
import { cleanFingerprint, safetyCode } from '../net/seal';
import { useApp } from '../state/AppState';
import { useShareNote } from '../lib/share';


export default function Room({ joinCode }: { joinCode: string | null }) {
  const room = useRoom();
  const inRoom = room.status === 'open' || room.status === 'reconnecting';
  if (inRoom || room.status === 'connecting') return <Lobby />;
  return <Start joinCode={joinCode} />;
}

/* ---------- Not in a room yet: host or join ---------- */

function Start({ joinCode }: { joinCode: string | null }) {
  const room = useRoom();
  const { profile, setName, rerollColor } = useProfile();
  // A join that failed comes back here: keep the code typed, to fix or try again.
  const failed = room.status === 'error' && room.role === 'guest' ? room.code : null;
  // A join link: the code, then a dot and the host's key fingerprint (router.ts joinLink).
  const [linkCode, linkFp] = (joinCode ?? '').split('.');
  const [code, setCode] = useState(() => (joinCode ? normalizeCode(linkCode) : (failed ?? '')));
  const [nameMissing, setNameMissing] = useState(false);
  // A link that was cut off on its way: type the code instead.
  const fromLink = normalizeCode(linkCode).length === 4;

  const ready = () => {
    if (profile.name.trim()) return true;
    setNameMissing(true);
    sfx.boo();
    buzz([30, 40, 30]);
    document.getElementById('room-nick')?.focus({ preventScroll: true });
    return false;
  };

  const doJoin = () => {
    if (!ready()) return;
    if (code.length < 4) {
      sfx.boo();
      document.getElementById('room-code')?.focus({ preventScroll: true });
      return;
    }
    // The link's fingerprint counts only for the room the link is for.
    const fp = fromLink && code === normalizeCode(linkCode) ? cleanFingerprint(linkFp) : null;
    room.join(code, { ...profile, name: profile.name.trim() }, fp);
  };

  return (
    <main className="screen">
      {/* Back and title stay at the top while the page scrolls under them. */}
      <div className="screen-head">
        <TopBar onBack={() => navigate(backTo(paths.home))} />
        <h1 className="large-title">{t('Play together')}</h1>
      </div>
      <p className="lead">{t('Everyone joins the same room with their own phone. One phone hosts, the others scan the QR code or type the room code.')}</p>

      {room.message && <p className={`notice ${room.status === 'error' ? 'bad' : ''}`}>{room.message}</p>}

      <section className="me-card">
        {/* With a photo, the avatar opens the profile; without one, a tap rolls a new colour. */}
        <Tap
          className="player-avatar me-avatar"
          style={{ '--chip': profile.color } as CSSProperties}
          onClick={profile.photo ? () => navigate(paths.profile, window.location.hash.slice(1)) : rerollColor}
          ariaLabel={profile.photo ? t('Your profile') : t('New colour')}
        >
          <Avatar name={profile.name} color={profile.color} photo={profile.photo} />
        </Tap>
        <label className="me-field" htmlFor="room-nick">
          <span className="me-label">{unfill(t('Your name'))}</span>
          <input
            id="room-nick"
            type="search"
            name="prost-nick"
            className={`me-input${nameMissing && !profile.name.trim() ? ' missing' : ''}`}
            value={profile.name}
            maxLength={18}
            placeholder={unfill(t('Type your name'))}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            autoCapitalize="words"
            enterKeyHint="done"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      </section>
      <button type="button" className="text-btn me-profile-link" onClick={() => navigate(paths.profile, window.location.hash.slice(1))}>
        {profile.photo ? t('Edit your profile') : t('Add a photo to your profile')}
      </button>

      {fromLink ? (
        <div className="stack">
          <BigButton size="xl" onClick={doJoin}>
            {t('Join room {code}', { code })}
          </BigButton>
          <button type="button" className="text-btn" onClick={() => navigate(paths.room)}>
            {t('Host my own room instead')}
          </button>
        </div>
      ) : (
        <>
          <BigButton size="xl" onClick={() => ready() && room.host({ ...profile, name: profile.name.trim() })}>
            {t('Host a room')}
          </BigButton>

          <div className="divider">
            <span>{t('or join one')}</span>
          </div>

          <form
            className="join-row"
            onSubmit={(e) => {
              e.preventDefault();
              doJoin();
            }}
          >
            <input
              id="room-code"
              type="search"
              name="prost-room"
              className="code-input"
              value={code}
              placeholder={t('Code')}
              maxLength={6}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              enterKeyHint="go"
              aria-label={t('Room code')}
              onChange={(e) => setCode(normalizeCode(e.target.value))}
            />
            <button type="submit" className="join-btn" disabled={code.length < 4}>
              {t('Join')}
            </button>
          </form>
        </>
      )}

      <p className="fine-print">
        {t('Works on any network, Wi-Fi or mobile data, even when the phones are on different ones. Keep the app open on the host phone.')}
      </p>
    </main>
  );
}

/* ---------- In a room: the lobby ---------- */

function Lobby() {
  const room = useRoom();
  const { profile } = useProfile();
  const { replacePlayers } = useApp();
  const [armLeave, setArmLeave] = useState(false);
  const [note, shareNote] = useShareNote();
  const isHost = room.role === 'host';
  const code = room.code ?? '';
  // Only a phone that joins now pops in; the ones already in the room just show.
  const [listed] = useState(() => new Set(room.members.map((m) => m.id)));

  useEffect(() => {
    if (!armLeave) return;
    const timeout = setTimeout(() => setArmLeave(false), 3000);
    return () => clearTimeout(timeout);
  }, [armLeave]);

  // The game the room is on: its screen loads now, so joining it shows no loading state.
  useEffect(() => {
    const game = room.game ? findGame(room.game) : undefined;
    if (game) void loadGame(game);
  }, [room.game]);

  if (room.status === 'connecting') {
    return (
      <main className="screen">
        <TopBar onBack={() => room.leave()} icon="close" />
        <div className="connecting">
          <h1 className="bd-title">{isHost ? t('Opening the room…') : t('Joining {code}…', { code })}</h1>
          <p className="lead">{t('This takes a few seconds.')}</p>
        </div>
        <div className="sticky-action">
          <BigButton variant="glass" onClick={() => room.leave()}>
            {t('Cancel')}
          </BigButton>
        </div>
      </main>
    );
  }

  // Only a key this phone knows to be the host's goes into the link it shows (a guest's unchecked one doesn't).
  const link = joinLink(code, room.verified ? room.fingerprint : null);
  const share = () => {
    const text = t('Join my prost room: {code}', { code });
    return shareNote({ title: t('prost room'), text, url: link });
  };

  const online = room.members.filter((m) => m.online).length;
  const running = room.game ? findGame(room.game) : undefined;

  return (
    <main className="screen">
      {/* Back and the title stay at the top while the room scrolls under them. */}
      <div className="screen-head">
        <TopBar onBack={() => navigate(backTo(paths.home))} title={isHost ? t('Your room') : t('Room')} />
      </div>

      {room.status === 'reconnecting' && <p className="notice">{t('Connection lost. Reconnecting to the host…')}</p>}

      <section className="room-code-card">
        <span className="kicker">{t('Room code')}</span>
        <span className="room-code" aria-label={t('Room code {code}', { code: code.split('').join(' ') })}>
          {code}
        </span>
        <QrCode text={link} label={t('QR code to join room {code}', { code })} />
        <span className="fine-print">{t('Scan with the camera to join')}</span>
        <button type="button" className={`link-btn${note === 'copied' ? ' confirmed' : ''}`} onClick={() => void share()}>
          <span key={note ?? 'share'} className="swap-in" aria-live="polite">
            {note === 'copied' ? t('Link copied ✓') : note === 'failed' ? t('Couldn’t copy') : t('Share link')}
          </span>
        </button>
        {room.fingerprint && (
          <span className="room-safety">
            <span className="kicker">{t('Safety code')}</span>
            <span className="room-safety-code">{safetyCode(room.fingerprint)}</span>
            <span className="fine-print">
              {isHost
                ? t('The QR code and link carry it. Anyone who typed the room code can compare it with their screen.')
                : room.verified
                  ? t('Checked: you joined with the host’s QR code or link.')
                  : t('Compare it with the host’s screen. If it is different, leave the room.')}
            </span>
          </span>
        )}
      </section>

      {isHost && room.contested && (
        <p className="notice" role="alert">
          {t('Another phone claims this room on the rooms server. Phones that join with your QR code or link still reach only you; anyone who typed the code should check the safety code.')}
        </p>
      )}
      {isHost && room.seatAlert && (
        <p className="notice" role="alert">
          {t('Another phone tried to take {name}’s seat. It was kept out.', { name: room.seatAlert })}
        </p>
      )}

      <section className="section">
        <div className="section-head">
          <h2 className="section-title">{t('Players')}</h2>
          <span className="fine-print">
            {online === 1 ? t('{n} phone connected', { n: online }) : t('{n} phones connected', { n: online })}
          </span>
        </div>
        <ul className="member-list">
          {room.members.map((m) => (
            <li key={m.id} className={`member-row${listed.has(m.id) ? '' : ' pop-in'}${m.online ? '' : ' offline'}`}>
              <span className="player-avatar" style={{ '--chip': m.color } as CSSProperties}>
                <Avatar name={m.name} color={m.color} photo={m.photo} />
              </span>
              <span className="member-text">
                <span className="member-name">{m.name}</span>
                <span className="member-tags">
                  {m.host && <span className="tag-pill">{t('Host')}</span>}
                  {m.id === room.myId && <span className="tag-pill you">{t('You')}</span>}
                  {!m.online && <span className="tag-pill off">{t('Offline')}</span>}
                </span>
              </span>
              <span className={`online-dot${m.online ? ' on' : ''}`} aria-label={m.online ? t('Online') : t('Offline')} />
              {isHost && !m.host && (
                <Tap className="player-remove" onClick={() => room.removeMember(m.id)} ariaLabel={t('Remove {name}', { name: m.name })}>
                  <CloseIcon />
                </Tap>
              )}
            </li>
          ))}
          {/* Holds the place of the first phone to join, so the list doesn't jump when it comes. */}
          {room.members.length <= 1 && isHost && (
            <li className="member-row waiting" aria-live="polite">
              <span className="player-avatar member-waiting-avatar" aria-hidden="true">
                <span className="member-waiting-dots">
                  <i />
                  <i />
                  <i />
                </span>
              </span>
              <span className="member-text">
                <span className="member-waiting-title">{t('Waiting for the others to join…')}</span>
                <span className="fine-print">{t('They scan the QR code or type {code}.', { code })}</span>
              </span>
            </li>
          )}
        </ul>
      </section>

      {isHost && (
        <button type="button" role="switch" aria-checked={room.locked} className={`setting-row room-lock${room.locked ? ' on' : ''}`} onClick={() => room.setLocked(!room.locked)}>
          <span className="setting-text">
            <span className="setting-label">{t('Lock the room')}</span>
            <span className="setting-hint">{t('No new phones can join. Everyone in the room can still come back.')}</span>
          </span>
          <span className="switch">
            <span className="switch-knob" />
          </span>
        </button>
      )}

      <Tap className="cheers-btn" onClick={room.sendCheers}>
        <span className="cheers-emoji" aria-hidden="true">
          <RowIcon name="cheers" />
        </span>
        <span>{t('Cheers')}</span>
        <span className="cheers-sub">{t('Shows up on every phone')}</span>
      </Tap>

      {running ? (
        <BigButton size="xl" onClick={() => navigate(paths.online(running.id))}>
          {t('Back to {game}', { game: t(running.name) })}
        </BigButton>
      ) : isHost ? (
        <section className="section">
          <h2 className="section-title">{t('Games for every phone')}</h2>
          <div className="online-games">
            {onlineGames().map((g) => (
              <Tap
                key={g.id}
                className="online-game"
                style={{ '--card-bg': g.color } as CSSProperties}
                onClick={() => {
                  room.startGame(g.id);
                  navigate(paths.online(g.id));
                }}
              >
                <span className="online-game-emoji">
                  <GameGlyph game={g} />
                </span>
                <span className="online-game-text">
                  <span className="online-game-name">{t(g.name)}</span>
                  <span className="online-game-tagline">{t(g.tagline)}</span>
                </span>
                <span className="online-game-go">{t('Start')}</span>
              </Tap>
            ))}
          </div>
          <p className="fine-print">{t('Or use everyone in the room as the player list for the one-phone games:')}</p>
          <BigButton
            variant="glass"
            disabled={room.members.length < 2}
            onClick={() => {
              replacePlayers(room.members.map((m) => ({ name: m.name, avatar: m.avatar, color: m.color, photo: m.photo, personId: m.id === room.myId ? profile.clientId : m.id })));
              navigate(paths.players(), paths.room);
            }}
          >
            {t('Use as player list')}
          </BigButton>
        </section>
      ) : (
        <p className="lead center">{t('Waiting for the host to start a game…')}</p>
      )}

      <button
        type="button"
        className={`text-btn bad${armLeave ? ' danger' : ''}`}
        onClick={() => {
          buzz();
          if (armLeave) room.leave();
          else setArmLeave(true);
        }}
      >
        {armLeave
          ? isHost
            ? t('Tap again to close the room for everyone')
            : t('Tap again to leave')
          : isHost
            ? t('Close room')
            : t('Leave room')}
      </button>
    </main>
  );
}
