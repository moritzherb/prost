import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';
import { rememberPeople } from '../lib/people';
import { buzz, sfx } from '../lib/fx';
import { load } from '../lib/storage';
import { cloudOn } from './cloud';
import { capsWith, cleanCaps, newRoomCode, peerIdFor, SEALED_CAP, type Member, type Profile, type ToGuest, type ToHost } from './protocol';
import { SUPABASE_LINE } from './realtime';
import { DataConnection, Peer, type PeerError } from './relay';
import { forgetSavedGames } from './saved';
import { admit, inOrder, isPublicKey, myKeyPair, pairKey, seal, sealContext, unseal } from './seal';
import { useApp } from '../state/AppState';

export type RoomStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'error' | 'closed';

export interface Cheers {
  key: number;
  name: string;
}

type GameListener = (data: unknown, fromId: string | null) => void;

interface RoomState {
  status: RoomStatus;
  role: 'host' | 'guest' | null;
  code: string | null;
  members: Member[];
  /** Human-readable reason for 'error' / 'closed'. */
  message: string | null;
  /** The latest cheers, for the toast. */
  cheers: Cheers | null;
  /** Game the host is running for the whole room (null = lobby). */
  game: string | null;
  /** Host: start a game for everyone in the room (their phones open it too). */
  startGame: (id: string) => void;
  /** Host: back to the lobby for everyone. */
  endGame: () => void;
  /** This phone's member id. */
  myId: string | null;
  host: (profile: Profile, preferredCode?: string) => void;
  join: (code: string, profile: Profile) => void;
  leave: () => void;
  removeMember: (id: string) => void;
  sendCheers: () => void;
  /** For games: guest → host. */
  /** Returns false if there is no open connection to the host right now. */
  sendToHost: (data: unknown) => boolean;
  /** For games: host → every guest. */
  broadcast: (data: unknown) => void;
  /** For games: host → one guest (e.g. a private hand). */
  sendTo: (memberId: string, data: unknown) => void;
  /** For games: hear game messages. Returns an unsubscribe function. */
  onGame: (listener: GameListener) => () => void;
}

const Ctx = createContext<RoomState | null>(null);

const GUEST_RETRY_MS = 2500;
/** A guest keeps trying this long to get back to the host: long enough for a tunnel or a dead spot on the road. */
const GUEST_GIVE_UP_MS = 10 * 60_000;
/** Joining: try again after this long without an answer from the host, and give up after this long. */
const JOIN_RETRY_MS = 8000;
const JOIN_GIVE_UP_MS = 24_000;
const HOST_SAME_CODE_TRIES = 8;
/** A guest says hello again this often until the host answers it (a first message can get lost). */
const HELLO_RETRY_MS = 2000;
/** …and asks who's in this often, so a missed change (someone back online) never sticks. */
const LOBBY_SYNC_MS = 15_000;

// The room this tab is in, so a reload (phones do that in the background) rejoins it.
const SESSION_KEY = 'prost:room';
type SavedRoom = { role: 'host' | 'guest'; code: string; game?: string | null };
function saveRoom(room: SavedRoom | null) {
  try {
    if (room) sessionStorage.setItem(SESSION_KEY, JSON.stringify(room));
    else {
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(KEYS_KEY);
    }
  } catch {
    /* storage blocked */
  }
}
function savedRoom(): SavedRoom | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as SavedRoom) : null;
  } catch {
    return null;
  }
}

// The keys seen in the room (seal.ts), kept with it for a reload: the host's list of which key each
// guest proved (so nobody else takes that seat), a guest's copy of the host's key.
const KEYS_KEY = 'prost:room-keys';
type RoomKeys = { code: string; guests: Record<string, string>; host?: string };
function roomKeys(code: string): RoomKeys {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEYS_KEY) ?? 'null') as RoomKeys | null;
    if (raw?.code === code && typeof raw.guests === 'object' && raw.guests) return raw;
  } catch {
    /* storage blocked or damaged */
  }
  return { code, guests: {} };
}
function saveRoomKeys(keys: RoomKeys) {
  try {
    sessionStorage.setItem(KEYS_KEY, JSON.stringify(keys));
  } catch {
    /* storage blocked */
  }
}

/** Sealing on one link: its key, and its queue (messages are sealed and opened in order). */
interface Link {
  key: CryptoKey;
  run: ReturnType<typeof inOrder>;
}

/**
 * The rooms server: our Supabase project when the app is built with it, else the public MQTT
 * servers in relay.ts. VITE_RELAY_SERVERS sets other ones (local tests: ws://… MQTT, or "supabase").
 */
const servers = (import.meta.env.VITE_RELAY_SERVERS as string | undefined)?.split(',').filter(Boolean) ?? (cloudOn ? [SUPABASE_LINE] : undefined);

function friendlyError(err: PeerError, code: string | null) {
  switch (err.type) {
    case 'peer-unavailable':
      return t('No room with code {code}. Check the code or ask the host to open the room again.', { code: code ?? '' });
    case 'network':
      return t('No connection to the room server. Check your internet and try again.');
    default:
      return t('Something went wrong with the connection. Try again.');
  }
}

export function RoomProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<RoomStatus>('idle');
  const [role, setRole] = useState<'host' | 'guest' | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [cheers, setCheers] = useState<Cheers | null>(null);
  const app = useApp();
  const refreshProfiles = useRef(app.refreshProfiles);
  refreshProfiles.current = app.refreshProfiles;
  const [game, setGame] = useState<string | null>(null);
  const gameRef = useRef<string | null>(null);

  // Live connection objects live in refs: they change without needing a re-render.
  const peer = useRef<Peer | null>(null);
  const toHost = useRef<DataConnection | null>(null);
  const guests = useRef(new Map<string, DataConnection>()); // memberId → connection (host only)
  /** Host: the guests' links that are sealed. */
  const links = useRef(new WeakMap<DataConnection, Link>());
  /** Host: which key each guest proved. Guest: the host's key. */
  const keys = useRef<RoomKeys>({ code: '', guests: {} });
  /** Guest: send to the host on the current link (sealed once it can be; false: can't right now). */
  const sendHost = useRef<(msg: ToHost) => boolean>(() => false);
  const membersRef = useRef<Member[]>([]);
  const codeRef = useRef<string | null>(null);
  const profileRef = useRef<Profile | null>(null);
  const listeners = useRef(new Set<GameListener>());
  const retry = useRef<{ timer?: number; since?: number }>({});
  const joinTimer = useRef<number | undefined>(undefined);
  /** Reopening our own room after a reload: the next try (cancelled when leaving). */
  const hostTimer = useRef<number | undefined>(undefined);
  const everConnected = useRef(false);
  const cheersKey = useRef(0);

  const showCheers = useCallback((name: string) => {
    setCheers({ key: ++cheersKey.current, name });
    sfx.pop();
    buzz([40, 50, 40]);
  }, []);

  const setAllMembers = (list: Member[]) => {
    membersRef.current = list;
    setMembers(list);
    // Everyone met here can join the crew for the one-phone games later; the ones already in it
    // look as they do now (a photo put up since, say).
    rememberPeople(list, profileRef.current?.clientId);
    refreshProfiles.current(list.map((m) => ({ personId: m.id, name: m.name, avatar: m.avatar, color: m.color, photo: m.photo })));
  };

  const emitGame = (data: unknown, fromId: string | null) => listeners.current.forEach((l) => l(data, fromId));

  const teardown = useCallback(() => {
    window.clearTimeout(retry.current.timer);
    window.clearTimeout(joinTimer.current);
    window.clearTimeout(hostTimer.current);
    retry.current = {};
    // Forget them before closing: a closing link reports 'close' at once, and that must not look
    // like a lost connection to reconnect.
    const conn = toHost.current;
    const p = peer.current;
    toHost.current = null;
    peer.current = null;
    conn?.close();
    guests.current.forEach((c) => c.close());
    guests.current.clear();
    p?.destroy();
  }, []);

  /* ---------------- Host ---------------- */

  /** Host → one guest's link: sealed if the link is, else in the clear (an old app). */
  const sendOn = useCallback((c: DataConnection | undefined, memberId: string, msg: ToGuest) => {
    if (!c?.open) return;
    const link = links.current.get(c);
    if (!link) return c.send(msg);
    const room = codeRef.current ?? '';
    void link.run(async () => {
      const x = await seal(link.key, msg, sealContext('to-guest', room, memberId));
      if (c.open) c.send({ t: 'sealed', x } satisfies ToGuest);
    });
  }, []);

  const lobbyMsg = (): Extract<ToGuest, { t: 'lobby' }> => ({ t: 'lobby', code: codeRef.current ?? '', members: membersRef.current, game: gameRef.current, key: keys.current.host });

  const broadcastLobby = useCallback(() => {
    const msg = lobbyMsg();
    guests.current.forEach((c, id) => sendOn(c, id, msg));
  }, [sendOn]);

  const hostSend = (memberId: string, msg: ToGuest) => sendOn(guests.current.get(memberId), memberId, msg);

  const host = useCallback(
    (profile: Profile, preferredCode?: string, attempt = 0) => {
      teardown();
      profileRef.current = profile;
      setRole('host');
      setStatus('connecting');
      setMessage(null);
      const roomCode = preferredCode ?? newRoomCode();
      if (!preferredCode) {
        // A new room: nobody in it yet (the host joins on 'open').
        setAllMembers([]);
        gameRef.current = null;
        setGame(null);
      }
      codeRef.current = roomCode;
      setCode(roomCode);
      // Reopening after a reload: the guests keep the seats their keys proved.
      keys.current = preferredCode ? roomKeys(roomCode) : { code: roomCode, guests: {} };
      void myKeyPair().then((k) => {
        if (codeRef.current !== roomCode) return;
        keys.current.host = k?.pub;
        saveRoomKeys(keys.current);
      });
      const p = new Peer({ id: peerIdFor(roomCode), owner: profile.clientId, servers });
      peer.current = p;

      // 'open' comes again after every reconnect to the signalling server (the guests' links stay
      // up meanwhile): only the first one starts the member list.
      p.on('open', () => {
        setStatus('open');
        saveRoom({ role: 'host', code: roomCode, game: gameRef.current });
        if (!membersRef.current.some((m) => m.host)) {
          setAllMembers([{ id: profile.clientId, name: profile.name, avatar: profile.avatar, color: profile.color, photo: profile.photo, host: true, online: true, caps: capsWith(!!globalThis.crypto?.subtle) }]);
        }
      });

      p.on('connection', (conn) => {
        /** Who this link is, once known: at the hello of an old app, at the first sealed message otherwise. */
        let memberId: string | null = null;
        let link: Link | null = null;
        /** A hello with a key, not proven yet: the link is that phone once it sends a message sealed with that key. */
        let claim: { profile: Profile; pub: string; key: Promise<CryptoKey | null> } | null = null;
        const run = inOrder();

        const welcome = (pr: Profile, sealed: boolean) => {
          memberId = pr.clientId;
          // Same phone again (reconnect): replace the old connection, keep the seat.
          const old = guests.current.get(pr.clientId);
          if (old && old !== conn) old.close();
          guests.current.set(pr.clientId, conn);
          const others = membersRef.current.filter((m) => m.id !== pr.clientId);
          const existing = membersRef.current.find((m) => m.id === pr.clientId);
          // Only a small picture is passed on to everyone (anything else is dropped).
          const photo = typeof pr.photo === 'string' && pr.photo.startsWith('data:image/') && pr.photo.length < 16_000 ? pr.photo : undefined;
          const caps = cleanCaps(pr.caps)?.filter((c) => sealed || c !== SEALED_CAP);
          const member: Member = { id: pr.clientId, name: pr.name, avatar: pr.avatar, color: pr.color, photo, host: false, online: true, caps };
          setAllMembers(existing ? membersRef.current.map((m) => (m.id === pr.clientId ? member : m)) : [...others, member]);
          if (!existing) {
            sfx.tick();
            buzz(20);
          }
          broadcastLobby();
        };

        // From a member (proven, or an old app's link).
        const handle = (msg: ToHost) => {
          if (!memberId) return;
          if (msg.t === 'sync') {
            hostSend(memberId, lobbyMsg());
          } else if (msg.t === 'cheers') {
            const from = membersRef.current.find((m) => m.id === memberId)?.name ?? t('Someone');
            showCheers(from);
            guests.current.forEach((c, id) => sendOn(c, id, { t: 'cheers', from }));
          } else if (msg.t === 'game') {
            emitGame(msg.data, memberId);
          } else if (msg.t === 'leave') {
            const gone = memberId;
            guests.current.delete(gone);
            setAllMembers(membersRef.current.filter((m) => m.id !== gone));
            broadcastLobby();
          }
        };

        const onData = async (raw: unknown) => {
          const msg = raw as ToHost;
          if (!msg || typeof msg !== 'object') return;
          if (msg.t === 'sealed') {
            const id = link ? memberId : claim?.profile.clientId;
            const key = link?.key ?? (claim ? await claim.key : null);
            if (!id || !key) return;
            const inner = (await unseal(key, msg.x, sealContext('to-host', codeRef.current ?? '', id))) as ToHost | undefined;
            if (!inner || typeof inner !== 'object' || inner.t === 'sealed') return;
            if (!link && claim) {
              // The proof: this link holds the key it offered. Still the key that phone is known by?
              if (admit(keys.current.guests[id], claim.pub) === 'reject') return;
              keys.current.guests[id] = claim.pub;
              saveRoomKeys(keys.current);
              link = { key, run };
              links.current.set(conn, link);
              const pr = inner.t === 'hello' && inner.profile?.clientId === id ? inner.profile : claim.profile;
              claim = null;
              welcome(pr, true);
              if (inner.t !== 'hello') handle(inner);
              return;
            }
            if (inner.t === 'hello') {
              if (inner.profile?.clientId === memberId) welcome(inner.profile, true);
            } else handle(inner);
            return;
          }
          // A sealed link takes nothing in the clear (anyone could put that on it).
          if (link) return;
          if (msg.t === 'hello') {
            const pr = msg.profile;
            if (!pr || typeof pr.clientId !== 'string' || !pr.clientId || (memberId && memberId !== pr.clientId)) return;
            const verdict = admit(keys.current.guests[pr.clientId], msg.key);
            if (verdict === 'reject') return; // that seat is someone else's phone
            const mine = verdict === 'prove' ? await myKeyPair() : null;
            // An old app, or no encryption on this phone: as before, in the clear.
            if (!mine || !isPublicKey(msg.key)) return welcome(pr, false);
            if (claim?.pub !== msg.key || claim.profile.clientId !== pr.clientId) {
              claim = { profile: pr, pub: msg.key, key: pairKey(mine.priv, msg.key).catch(() => null) };
            }
            if (conn.open) conn.send({ ...lobbyMsg(), key: mine.pub } satisfies ToGuest);
            return;
          }
          handle(msg);
        };
        conn.on('data', (raw) => void run(() => onData(raw)));
        conn.on('close', () => {
          if (!memberId || guests.current.get(memberId) !== conn) return;
          guests.current.delete(memberId);
          setAllMembers(membersRef.current.map((m) => (m.id === memberId ? { ...m, online: false } : m)));
          broadcastLobby();
        });
      });

      // Lost the signalling server (phone slept, network hiccup): reconnect, data links stay up.
      p.on('disconnected', () => {
        if (!p.destroyed) window.setTimeout(() => !p.destroyed && p.reconnect(), 1500);
      });

      p.on('error', (err) => {
        if (err.type === 'unavailable-id') {
          // Reopening our own room after a reload: the server may still hold the old
          // connection for a few seconds, so keep trying the same code (guests are waiting
          // on it). Otherwise someone else has this code: pick another one.
          if (preferredCode && attempt < HOST_SAME_CODE_TRIES) {
            p.destroy();
            hostTimer.current = window.setTimeout(() => host(profile, preferredCode, attempt + 1), 2000);
          } else host(profile);
          return;
        }
        if (err.type === 'network') {
          if (membersRef.current.length) return; // room already running; 'disconnected' handles it
        }
        saveRoom(null);
        setStatus('error');
        setMessage(friendlyError(err, roomCode));
      });
    },
    [teardown, broadcastLobby, showCheers, sendOn],
  );

  /* ---------------- Guest ---------------- */

  const connectToHost = useCallback(() => {
    const p = peer.current;
    const roomCode = codeRef.current;
    const profile = profileRef.current;
    if (!p || p.destroyed || !roomCode || !profile) return;
    // Already linked to the host ('open' comes again after a reconnect to the signalling server).
    if (toHost.current?.open) return;
    if (p.disconnected) p.reconnect();
    // A try that never got through is dropped before the next one.
    if (toHost.current && !toHost.current.open) toHost.current.close();
    const conn = p.connect(peerIdFor(roomCode));
    toHost.current = conn;
    // Until the host has this phone in the room (on this link), say hello again: a lost hello would
    // leave this phone linked but unknown to the host, shown offline, its moves ignored.
    let answered = false;
    let helloAgain: number | undefined;
    let lobbySync: number | undefined;
    // Sealed to the host once its key is known (seal.ts); `heard`: the host has sent something sealed.
    let link: Link | null = null;
    let heard = false;
    /** The host answered without a key: an old app (or no encryption there), so everything in the clear. */
    let plainHost = false;
    let mine: Awaited<ReturnType<typeof myKeyPair>> = null;
    const run = inOrder();
    const send = (msg: ToHost) => {
      if (!conn.open) return false;
      if (link) {
        const k = link.key;
        void run(async () => {
          const x = await seal(k, msg, sealContext('to-host', roomCode, profile.clientId));
          if (conn.open) conn.send({ t: 'sealed', x } satisfies ToHost);
        });
        return true;
      }
      // In the clear only to a host known to have no key (and only the hello before that is known).
      if (!plainHost || keys.current.host) return false;
      conn.send(msg);
      return true;
    };
    const me = () => ({ ...profile, caps: capsWith(!!mine) });
    const hello = () => (link ? send({ t: 'hello', profile: me() }) : conn.send({ t: 'hello', profile: me(), key: mine?.pub } satisfies ToHost));

    conn.on('open', () =>
      void run(async () => {
        mine = await myKeyPair();
        if (toHost.current !== conn || !conn.open) return;
        window.clearTimeout(joinTimer.current);
        everConnected.current = true;
        saveRoom({ role: 'guest', code: roomCode });
        retry.current.since = undefined;
        sendHost.current = send;
        hello();
        helloAgain = window.setInterval(() => !answered && hello(), HELLO_RETRY_MS);
        lobbySync = window.setInterval(() => document.visibilityState === 'visible' && send({ t: 'sync' }), LOBBY_SYNC_MS);
        // Already in the room (on another link before): open as before; else once the host lets us in.
        if (membersRef.current.some((m) => m.id === profile.clientId)) setStatus('open');
        setMessage(null);
      }),
    );

    const onData = async (raw: unknown) => {
      let msg = raw as ToGuest;
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'sealed') {
        if (!link) return;
        const inner = (await unseal(link.key, msg.x, sealContext('to-guest', roomCode, profile.clientId))) as ToGuest | undefined;
        if (!inner || typeof inner !== 'object' || inner.t === 'sealed') return;
        heard = true;
        msg = inner;
      } else if (heard) {
        return; // a sealed link takes nothing in the clear (anyone could put that on it)
      } else if (keys.current.host || (mine && msg.t === 'lobby' && msg.key !== undefined)) {
        // A host with a key: in the clear, only its key (for the first link, or the same key again).
        if (msg.t !== 'lobby' || !mine || !isPublicKey(msg.key) || (keys.current.host && keys.current.host !== msg.key)) return;
        if (!link) {
          keys.current = { ...keys.current, code: roomCode, host: msg.key };
          saveRoomKeys(keys.current);
          const k = await pairKey(mine.priv, msg.key).catch(() => null);
          if (!k || toHost.current !== conn) return;
          link = { key: k, run };
          hello(); // sealed: proves this phone holds its key
        }
        return;
      }
      if (msg.t === 'lobby') {
        if (!link) plainHost = true;
        if (msg.members.some((m) => m.id === profile.clientId)) {
          answered = true;
          window.clearInterval(helloAgain);
          setStatus('open');
        }
        setAllMembers(msg.members);
        gameRef.current = msg.game;
        setGame(msg.game);
      } else if (msg.t === 'cheers') showCheers(msg.from);
      else if (msg.t === 'game') emitGame(msg.data, null);
      else if (msg.t === 'bye') {
        teardown();
        saveRoom(null);
        setStatus('closed');
        setMessage(msg.reason === 'removed' ? t('The host removed you from the room.') : t('The host closed the room.'));
      }
    };
    conn.on('data', (raw) => void run(() => onData(raw)));

    conn.on('close', () => {
      window.clearInterval(helloAgain);
      window.clearInterval(lobbySync);
      if (toHost.current !== conn || !peer.current) return;
      scheduleRetry();
    });
  }, [teardown, showCheers]);

  const scheduleRetry = useCallback(() => {
    if (!peer.current) return;
    const since = (retry.current.since ??= Date.now());
    // Only while the app is open: a phone locked in a pocket for a while is still in the room when
    // it comes back (the clock starts again then).
    if (document.visibilityState === 'visible' && Date.now() - since > GUEST_GIVE_UP_MS) {
      teardown();
      saveRoom(null);
      setStatus('error');
      setMessage(t('Lost the connection to the host. Ask them to keep the app open, then join again.'));
      return;
    }
    setStatus('reconnecting');
    window.clearTimeout(retry.current.timer);
    retry.current.timer = window.setTimeout(connectToHost, GUEST_RETRY_MS);
  }, [teardown, connectToHost]);

  const join = useCallback(
    (roomCode: string, profile: Profile) => {
      teardown();
      profileRef.current = profile;
      codeRef.current = roomCode;
      // The host's key, if this tab was in the room before (a reload): only that phone is the host.
      keys.current = roomKeys(roomCode);
      everConnected.current = false;
      setCode(roomCode);
      setRole('guest');
      setStatus('connecting');
      setMessage(null);
      setAllMembers([]);
      const p = new Peer({ servers });
      peer.current = p;
      p.on('open', connectToHost);
      // No answer from the host for a while: try again a couple of times, then say what's wrong
      // instead of waiting forever.
      const started = Date.now();
      const fail = (text: string) => {
        teardown();
        saveRoom(null);
        setStatus('error');
        setMessage(text);
      };
      const check = () => {
        if (everConnected.current || peer.current !== p) return;
        const late = Date.now() - started >= JOIN_GIVE_UP_MS;
        if (!p.open) {
          if (late) fail(t('No connection to the room server. Check your internet and try again.'));
          else joinTimer.current = window.setTimeout(check, JOIN_RETRY_MS);
          return;
        }
        if (late) {
          fail(t('Couldn’t reach the host’s phone. Make sure the app is open on it, then try again.'));
          return;
        }
        connectToHost();
        joinTimer.current = window.setTimeout(check, JOIN_RETRY_MS);
      };
      window.clearTimeout(joinTimer.current);
      joinTimer.current = window.setTimeout(check, JOIN_RETRY_MS);
      p.on('disconnected', () => {
        if (!p.destroyed) window.setTimeout(() => !p.destroyed && p.disconnected && p.reconnect(), 1500);
      });
      p.on('error', (err) => {
        if (err.type === 'peer-unavailable' && everConnected.current) {
          scheduleRetry(); // host is briefly gone (phone locked): keep trying
          return;
        }
        if (everConnected.current && (err.type === 'network')) {
          scheduleRetry();
          return;
        }
        teardown();
        saveRoom(null);
        setStatus('error');
        setMessage(friendlyError(err, roomCode));
      });
    },
    [teardown, connectToHost, scheduleRetry],
  );

  // Coming back to the app after the phone was locked, or out of a dead spot: reconnect right away.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !peer.current) return;
      if (peer.current.disconnected) peer.current.reconnect();
      if (role === 'guest' && !toHost.current?.open) {
        window.clearTimeout(retry.current.timer);
        retry.current.since = Date.now();
        connectToHost();
      } else if (role === 'guest') {
        // Back from the background: who came and went meanwhile.
        sendHost.current({ t: 'sync' });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [role, connectToHost]);

  // After a reload: go straight back into the room this tab was in.
  useEffect(() => {
    const saved = savedRoom();
    const profile = load<Profile | null>('me', null);
    if (!saved || !profile?.name) return;
    if (saved.role === 'host') {
      // Reopen the room with the game that was running, so it can pick up where it was.
      gameRef.current = saved.game ?? null;
      setGame(saved.game ?? null);
      host(profile, saved.code);
    }
    else join(saved.code, profile);
  }, []);

  useEffect(() => teardown, [teardown]);

  const value = useMemo<RoomState>(
    () => ({
      status,
      role,
      code,
      members,
      message,
      cheers,
      host,
      join,
      leave: () => {
        saveRoom(null);
        if (role === 'host') {
          guests.current.forEach((c, id) => sendOn(c, id, { t: 'bye', reason: 'closed' }));
          // Give the goodbye a moment to go out before the connections close.
          window.setTimeout(teardown, 300);
        } else {
          // Tell the host we're gone for good (not just a locked phone), then close a moment later.
          const conn = toHost.current;
          const p = peer.current;
          if (conn?.open) sendHost.current({ t: 'leave' });
          toHost.current = null;
          peer.current = null;
          teardown();
          window.setTimeout(() => {
            conn?.close();
            p?.destroy();
          }, 300);
        }
        setStatus('idle');
        setRole(null);
        setCode(null);
        setAllMembers([]);
        setMessage(null);
        gameRef.current = null;
        setGame(null);
      },
      game,
      myId: profileRef.current?.clientId ?? null,
      startGame: (id) => {
        if (role !== 'host') return;
        gameRef.current = id;
        setGame(id);
        saveRoom({ role: 'host', code: codeRef.current ?? '', game: id });
        broadcastLobby();
      },
      endGame: () => {
        if (role !== 'host') return;
        forgetSavedGames();
        gameRef.current = null;
        setGame(null);
        saveRoom({ role: 'host', code: codeRef.current ?? '' });
        broadcastLobby();
      },
      removeMember: (id) => {
        if (role !== 'host') return;
        hostSend(id, { t: 'bye', reason: 'removed' });
        const c = guests.current.get(id);
        guests.current.delete(id);
        window.setTimeout(() => c?.close(), 300);
        setAllMembers(membersRef.current.filter((m) => m.id !== id));
        broadcastLobby();
      },
      sendCheers: () => {
        if (role === 'host') {
          const from = profileRef.current?.name ?? t('Host');
          showCheers(from);
          guests.current.forEach((c, id) => sendOn(c, id, { t: 'cheers', from }));
        } else {
          sendHost.current({ t: 'cheers' });
        }
      },
      sendToHost: (data) => sendHost.current({ t: 'game', data }),
      broadcast: (data) => guests.current.forEach((c, id) => sendOn(c, id, { t: 'game', data })),
      sendTo: (memberId, data) => hostSend(memberId, { t: 'game', data }),
      onGame: (listener) => {
        listeners.current.add(listener);
        return () => listeners.current.delete(listener);
      },
    }),
    [status, role, code, members, message, cheers, game, host, join, teardown, broadcastLobby, showCheers, sendOn],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRoom() {
  const room = useContext(Ctx);
  if (!room) throw new Error('useRoom must be used inside <RoomProvider>');
  return room;
}
