import { useEffect, useRef } from 'react';
import { SEALED_CAP, SESSION_CAP } from '../net/protocol';
import { useRoom } from '../net/RoomProvider';
import { roomMessage, setRoomLink } from './roomSession';
import { joinRoomGame } from './sessions';

/** While a room game's screen is open, the room's phones share one verified session (roomSession.ts). */
export function useRoomSession(game: string) {
  const room = useRoom();
  const now = useRef(room);
  now.current = room;
  const { role, code, myId } = room;
  useEffect(() => {
    if (!role || !code || !myId) return;
    setRoomLink({
      host: role === 'host',
      code,
      game,
      me: myId,
      others: () => now.current.members.filter((m) => m.online && m.id !== myId && m.caps?.includes(SEALED_CAP) && m.caps.includes(SESSION_CAP)).map((m) => m.id),
      send: (to, m) => void (to === null ? now.current.sendToHost(m) : now.current.sendTo(to, m)),
    });
    const off = now.current.onGame((data, from) => roomMessage(data, from, (id) => joinRoomGame(game, id)));
    return () => {
      off();
      setRoomLink(null);
    };
  }, [game, role, code, myId]);
}
