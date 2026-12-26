import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import type { GameDefinition } from '../games/types';
import { t } from '../i18n';
import { buzz, sfx } from '../lib/fx';
import { showOverKeyboard } from '../lib/keyboard';
import { useListMotion } from '../lib/listMotion';
import { unfill } from '../lib/noAutofill';
import { joinLink } from '../lib/router';
import { useRoom } from '../net/RoomProvider';
import { MAX_PLAYERS, useApp, type Player } from '../state/AppState';
import Avatar from './Avatar';
import { ColourSheet, CrewStats, PersonChip, useRoomPeople } from './CrewParts';
import { CheckIcon, CloseIcon, PlusIcon } from './Icons';
import QrCode from './QrCode';
import Sheet from './Sheet';

/**
 * The crew in a window: from a game's setup menu (down to the fewest the game needs), and from the home
 * screen's Crew widget (no `game`), which also has everyone met in a room and takes everyone out at once.
 *
 * A press on a player brings the name into the field on top and changes it there: a bubble may stand
 * where the keyboard comes, and nothing here moves for it (`data-still`, lib/keyboard.ts).
 */
export default function CrewSheet({ game, open, onClose }: { game?: GameDefinition; open: boolean; onClose: () => void }) {
  const { players, addPlayer, addProfile, removePlayer, updatePlayer, clearPlayers } = useApp();
  const [name, setName] = useState('');
  /** Whose name stands in the field to be changed; else it is for a new player. */
  const [changing, setChanging] = useState<string | null>(null);
  const [colouring, setColouring] = useState<Player | null>(null);
  const [armed, setArmed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const motion = useListMotion(list, players);
  const people = useRoomPeople();
  // A game for so many and no more (that doesn't pick its players from the crew) stops at that.
  const cap = game?.maxPlayers != null && !game.picksPlayers ? Math.min(game.maxPlayers, MAX_PLAYERS) : MAX_PLAYERS;
  const full = players.length >= cap;
  const who = players.find((p) => p.id === changing);
  const duplicate = players.some((p) => p !== who && p.name.toLowerCase() === name.trim().toLowerCase());

  // Someone added: their chip is the last one, in sight over the keyboard too.
  const count = useRef(players.length);
  useEffect(() => {
    const added = players.length > count.current && list.current?.lastElementChild;
    count.current = players.length;
    if (added) showOverKeyboard(added as HTMLElement, list.current!);
  }, [players.length]);

  useEffect(() => {
    if (!armed) return;
    const timeout = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timeout);
  }, [armed]);

  const no = () => {
    sfx.boo();
    buzz([30, 40, 30]);
  };

  /** The name typed stays (unless it is none, or someone else's), and the field is for a new player again. */
  const keep = () => {
    if (!who) return;
    if (name.trim() && !duplicate && name.trim() !== who.name) updatePlayer(who.id, { name });
    setChanging(null);
    setName('');
  };

  const change = (p: Player) => {
    if (p === who) return;
    sfx.pop();
    buzz();
    // At once: a full crew's field takes the focus only when it is on, and a phone opens its keyboard only
    // for the tap itself.
    flushSync(() => {
      keep();
      setChanging(p.id);
      setName(p.name);
    });
    input.current?.focus({ preventScroll: true });
    input.current?.setSelectionRange?.(0, p.name.length);
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (who) {
      if (duplicate || !name.trim()) return no();
      if (name.trim() !== who.name) {
        sfx.pop();
        buzz();
      }
      keep();
      return input.current?.blur();
    }
    // Nothing typed: the keyboard's Done key puts it away.
    if (!name.trim() && document.activeElement === input.current) return input.current?.blur();
    if (!name.trim() || full || duplicate) return no();
    sfx.pop();
    buzz();
    motion.before();
    addPlayer(name);
    setName('');
    input.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <Sheet open={open} onClose={onClose} title={t('The crew')} closeLabel={t('Done')} still>
        {/* A tap on a button in here leaves the keyboard where it is (it went and came again on Android). */}
        <div className="crew-sheet" data-still onMouseDown={(e) => (e.target as Element).closest('button') && e.preventDefault()}>
          <form className={`add-player${who ? ' changing' : ''}`} onSubmit={submit}>
            {who && (
              <button
                type="button"
                className="crew-sheet-colour bd-avatar xs"
                style={{ background: who.color }}
                aria-label={t('Change colour of {name}', { name: who.name })}
                onClick={() => {
                  sfx.pop();
                  buzz();
                  keep();
                  input.current?.blur();
                  setColouring(who);
                }}
              >
                <Avatar name={name.trim() || who.name} color={who.color} photo={who.photo} />
              </button>
            )}
            <input
              ref={input}
              className="add-player-input"
              type="search"
              name="prost-player"
              aria-label={who ? t('Rename {name}', { name: who.name }) : t('Add player')}
              value={name}
              maxLength={18}
              placeholder={who ? who.name : full ? (cap < MAX_PLAYERS ? t('{n} players at most', { n: cap }) : t('Party’s full')) : unfill(t('Add a name'))}
              disabled={full && !who}
              enterKeyHint="done"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              autoCapitalize="words"
              onChange={(e) => setName(e.target.value)}
              onBlur={keep}
            />
            <button type="submit" className="add-player-btn" aria-label={who ? t('Done') : t('Add player')} disabled={full && !who}>
              {who ? <CheckIcon /> : <PlusIcon />}
            </button>
          </form>
          {/* Always there, so nothing moves when it has something to say. */}
          <div className="crew-sheet-line" aria-live="polite">
            {duplicate && name.trim() ? <span className="crew-sheet-warn">{t('Already playing. Try a nickname.')}</span> : who && !game && <CrewStats key={who.id} player={who} />}
          </div>
          <ul ref={list} className="crew-sheet-list sheet-list">
            {players.map((p) => (
              <li key={p.id} data-key={p.id} className={`crew-sheet-row${p === who ? ' on' : ''}`} style={{ '--chip': p.color } as CSSProperties}>
                <button type="button" className="crew-sheet-who" aria-label={t('Rename {name}', { name: p.name })} onClick={() => change(p)}>
                  <span className="bd-avatar xs" style={{ background: p.color }}>
                    <Avatar name={p.name} color={p.color} photo={p.photo} />
                  </span>
                  <span className="crew-sheet-name">{p.name}</span>
                </button>
                {players.length > (game ? Math.max(1, game.minPlayers) : 0) && (
                  <button
                    type="button"
                    className="crew-sheet-remove"
                    aria-label={t('Remove {name}', { name: p.name })}
                    onClick={(e) => {
                      sfx.boo();
                      buzz(30);
                      motion.leave(e.currentTarget.closest('li'), () => removePlayer(p.id));
                    }}
                  >
                    <CloseIcon />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!game && people.all.length > 0 && (
            <section className="crew-people" aria-label={t('From your rooms')}>
              <span className="crew-people-title">{t('From your rooms')}</span>
              <div className="crew-people-row">
                {people.free.map((pr) => (
                  <PersonChip
                    key={pr.personId}
                    person={pr}
                    mine={pr.personId === people.me}
                    onAdd={() => {
                      if (full) return no();
                      motion.before();
                      addProfile(pr);
                    }}
                  />
                ))}
              </div>
            </section>
          )}
          {!game && (
            <button
              type="button"
              className={`text-btn bad crew-sheet-all${armed ? ' danger' : ''}`}
              style={players.length > 1 ? undefined : { visibility: 'hidden' }}
              onClick={() => {
                buzz();
                if (armed) clearPlayers();
                setArmed(!armed);
              }}
            >
              {armed ? t('Tap again to remove everyone') : t('Remove everyone')}
            </button>
          )}
        </div>
      </Sheet>
      <ColourSheet player={colouring} onClose={() => setColouring(null)} />
    </>
  );
}

/**
 * The crew of a room game: everyone's on their own phone, so someone new joins the room with its
 * code or by scanning it, and plays along where the game can take them.
 */
export function RoomCrewSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const room = useRoom();
  const code = room.code ?? '';
  return (
    <Sheet open={open} onClose={onClose} title={t('The crew')} closeLabel={t('Done')}>
      <div className="crew-sheet">
        {code && (
          <section className="room-code-card crew-sheet-code">
            <span className="kicker">{t('Room code')}</span>
            <span className="room-code" aria-label={t('Room code {code}', { code: code.split('').join(' ') })}>
              {code}
            </span>
            <QrCode text={joinLink(code, room.verified ? room.fingerprint : null)} label={t('QR code to join room {code}', { code })} />
            <span className="fine-print">{t('Scan with the camera to join')}</span>
          </section>
        )}
        <ul className="crew-sheet-list">
          {room.members.map((m) => (
            <li key={m.id} className={`crew-sheet-row${m.online ? '' : ' offline'}`} style={{ '--chip': m.color } as CSSProperties}>
              <span className="bd-avatar xs" style={{ background: m.color }}>
                <Avatar name={m.name} color={m.color} photo={m.photo} />
              </span>
              <span className="crew-sheet-name">{m.name}</span>
              {/* The host can take someone out of the room (not themself). */}
              {room.role === 'host' && !m.host && (
                <button
                  type="button"
                  className="crew-sheet-remove"
                  aria-label={t('Remove {name}', { name: m.name })}
                  onClick={() => {
                    sfx.boo();
                    buzz(30);
                    room.removeMember(m.id);
                  }}
                >
                  <CloseIcon />
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}
