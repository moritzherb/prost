import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';
import { rememberPeople } from '../lib/people';
import { buzz, sfx } from '../lib/fx';
import { load } from '../lib/storage';
import { hash } from './accountSync';
import { cloudOn } from './cloud';
import { capsWith, cleanCaps, cleanToHost, newRoomCode, peerIdFor, SEALED_CAP, sealedOnly, type Member, type Profile, type ToGuest, type ToHost } from './protocol';
import { SUPABASE_LINE } from './realtime';
import { roomId } from './profile';
import { DataConnection, Peer, type PeerError } from './relay';
import { forgetSavedGames } from './saved';
import { fingerprint, hostKeyVerdict, inOrder, isPublicKey, LEGACY, myKeyPair, pairKey, seal, sealContext, seatVerdict, unseal } from './seal';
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
  /** The host phone's key fingerprint (seal.ts), once known: goes in the join link, shown as the safety code. */
  fingerprint: string | null;
  /** Guest: the host's key matched the fingerprint in the link this phone joined with. The host: always. */
  verified: boolean;
  /** Host: no new phones get in (the ones in the room can still come back). */
  locked: boolean;
  setLocked: (locked: boolean) => void;
  /** Host: someone tried to take a member's seat with another key (that member's name). */
  seatAlert: string | null;
  /** Host: another phone claims this room on the rooms server (it may be answering in its place). */
  contested: boolean;
  host: (profile: Profile, preferredCode?: string) => void;
  /** `fp`: the host's key fingerprint from a join link (the room code alone: trust the first answer). */
  join: (code: string, profile: Profile, fp?: string | null) => void;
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
/** A closed room stays this long for phones that are only on their way back: they notice a lost link within 4 s and need about 5 more. */
const CLOSED_TELL_MS = 15_000;
/** A guest says hello again this often until the host answers it (a first message can get lost). */
const HELLO_RETRY_MS = 2000;
/** …and asks who's in this often, so a missed change (someone back online) never sticks. */
const LOBBY_SYNC_MS = 15_000;
/**
 * A guest with neither a fingerprint from a link nor the host's key from before waits this long after
 * the first key that answers, in case a second phone answers as the host too (seal.ts, `hi`).
 */
const FIRST_KEY_WAIT_MS = 1200;
/** That many hellos with a key and no answer: the host is an old app, so join it the old way. */
const LEGACY_AFTER_TRIES = 4;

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
// guest proved (so nobody else takes that seat; LEGACY for an old app's), whether it let new phones
// in; a guest's copy of the host's key, and whether a join link's fingerprint vouched for it.
const KEYS_KEY = 'prost:room-keys';
type RoomKeys = { code: string; guests: Record<string, string>; host?: string; verified?: boolean; locked?: boolean };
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

/** Sealing on one link: its key, the guest's public key, and its queue (messages are sealed and opened in order). */
interface Link {
  key: CryptoKey;
  pub: string;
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
  const [hostFp, setHostFp] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [locked, setLockedState] = useState(false);
  const [seatAlert, setSeatAlert] = useState<string | null>(null);
  /** Host: another phone put up a claim on this room (seal.ts hostKeyVerdict). */
  const [contested, setContested] = useState(false);
  /** Guest: the fingerprint from the join link. */
  const expectFp = useRef<string | null>(null);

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
    // This phone's owner is in the crew under the profile's id, whatever this phone's seat is called;
    // another phone of theirs may have that one as its seat.
    const seat = profileRef.current?.clientId;
    const owner = load<Profile | null>('me', null)?.clientId ?? seat;
    rememberPeople(list.filter((m) => m.id !== owner), seat);
    refreshProfiles.current(list.map((m) => ({ personId: m.id === seat && owner ? owner : m.id, name: m.name, avatar: m.avatar, color: m.color, photo: m.photo })));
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
  const sendOn = useCallback((c: DataConnection | undefined, _memberId: string, msg: ToGuest) => {
    if (!c?.open) return;
    const link = links.current.get(c);
    if (!link) {
      // An old app's link: nothing of a game that keeps things from some phones.
      if (msg.t === 'game' && sealedOnly(gameRef.current)) return;
      return c.send(msg);
    }
    const room = codeRef.current ?? '';
    void link.run(async () => {
      const x = await seal(link.key, msg, sealContext('to-guest', room, link.pub));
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
    (me: Profile, preferredCode?: string, attempt = 0) => {
      const profile = { ...me, clientId: roomId(me.clientId) };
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
      setLockedState(!!keys.current.locked);
      setSeatAlert(null);
      setContested(false);
      setVerified(true);
      setHostFp(null);
      void myKeyPair().then(async (k) => {
        if (codeRef.current !== roomCode) return;
        keys.current.host = k?.pub;
        saveRoomKeys(keys.current);
        const fp = k ? await fingerprint(k.pub) : null;
        if (codeRef.current === roomCode) setHostFp(fp);
      });
      const p = new Peer({ id: peerIdFor(roomCode), owner: profile.clientId, servers });
      peer.current = p;
      // The room's claim names this phone's key: guests take only that key as the host's (seal.ts).
      void myKeyPair().then((k) => k && !p.destroyed && p.setClaimKey(k.pub));
      /** The host has closed this room: it is still there only to say so (see `leave`), and changes nothing here. */
      const closed = () => peer.current !== p;
      p.on('contested', () => !closed() && setContested(true));

      // 'open' comes again after every reconnect to the signalling server (the guests' links stay
      // up meanwhile): only the first one starts the member list.
      p.on('open', () => {
        if (closed()) return;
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
        /** A key offered with 'hi', not proven yet: the link is that phone once it sends a hello sealed with it. */
        let claim: { pub: string; key: Promise<CryptoKey | null> } | null = null;
        const run = inOrder();

        const welcome = (pr: Profile, sealed: boolean) => {
          memberId = pr.clientId;
          // Same phone again (reconnect): replace the old connection, keep the seat.
          const old = guests.current.get(pr.clientId);
          if (old && old !== conn) old.close();
          guests.current.set(pr.clientId, conn);
          const others = membersRef.current.filter((m) => m.id !== pr.clientId);
          const existing = membersRef.current.find((m) => m.id === pr.clientId);
          const caps = cleanCaps(pr.caps)?.filter((c) => sealed || c !== SEALED_CAP);
          const member: Member = { id: pr.clientId, name: pr.name, avatar: pr.avatar, color: pr.color, photo: pr.photo, host: false, online: true, caps };
          setAllMembers(existing ? membersRef.current.map((m) => (m.id === pr.clientId ? member : m)) : [...others, member]);
          if (!existing) {
            sfx.tick();
            buzz(20);
          }
          broadcastLobby();
        };

        /**
         * May this link be the phone with this id (offering this key, or none: an old app)? Not the host's
         * own id, not a seat another key holds, and in a locked room only someone who was in before.
         */
        const mayBe = (id: string, pub?: string, key?: CryptoKey) => {
          const turnAway = (reason: 'closed' | 'locked') => {
            const bye: ToGuest = { t: 'bye', reason };
            if (key && pub)
              void run(async () => {
                const x = await seal(key, bye, sealContext('to-guest', roomCode, pub));
                if (conn.open) conn.send({ t: 'sealed', x } satisfies ToGuest);
              });
            else if (conn.open) conn.send(bye);
            return false;
          };
          if (closed()) return turnAway('closed');
          const verdict = seatVerdict(id, keys.current.guests[id], pub, { hostId: profileRef.current?.clientId, locked: !!keys.current.locked });
          if (verdict === 'ok') return true;
          if (verdict === 'taken') {
            const name = membersRef.current.find((m) => m.id === id)?.name;
            if (name) setSeatAlert(name);
          } else if (verdict === 'locked') return turnAway('locked');
          return false;
        };

        // From a member (proven, or an old app's link).
        const handle = (msg: ToHost) => {
          if (!memberId) return;
          if (msg.t === 'sync') {
            // Every phone asks every few seconds: the whole list (photos) goes only to one that has another.
            const now = lobbyMsg();
            if (msg.have !== hash(JSON.stringify(now))) hostSend(memberId, now);
          } else if (msg.t === 'cheers') {
            const from = membersRef.current.find((m) => m.id === memberId)?.name ?? t('Someone');
            showCheers(from);
            guests.current.forEach((c, id) => sendOn(c, id, { t: 'cheers', from }));
          } else if (msg.t === 'game') {
            // An old app's link takes no part in a game that keeps things from some phones.
            if (!link && sealedOnly(gameRef.current)) return;
            emitGame(msg.data, memberId);
          } else if (msg.t === 'leave') {
            const gone = memberId;
            guests.current.delete(gone);
            setAllMembers(membersRef.current.filter((m) => m.id !== gone));
            broadcastLobby();
          }
        };

        const onData = async (raw: unknown) => {
          const msg = cleanToHost(raw);
          if (!msg || (memberId && closed())) return;
          if (msg.t === 'hi') {
            // A phone that seals: answer with this phone's key only. Who it is comes sealed.
            if (link || memberId || !isPublicKey(msg.key)) return;
            const mine = await myKeyPair();
            if (!mine) return; // no encryption here: that phone joins the old way after a few tries
            if (claim?.pub !== msg.key) claim = { pub: msg.key, key: pairKey(mine.priv, msg.key).catch(() => null) };
            if (conn.open) conn.send({ t: 'key', key: mine.pub } satisfies ToGuest);
            return;
          }
          if (msg.t === 'sealed') {
            const pub = link?.pub ?? claim?.pub;
            const key = link?.key ?? (claim ? await claim.key : null);
            if (!pub || !key) return;
            const inner = cleanToHost(await unseal(key, msg.x, sealContext('to-host', roomCode, pub)));
            if (!inner || inner.t === 'sealed' || inner.t === 'hi') return;
            if (!link) {
              // The proof: this link holds the key it offered. Its first message says who it is.
              if (inner.t !== 'hello' || !mayBe(inner.profile.clientId, pub, key)) return;
              keys.current.guests[inner.profile.clientId] = pub;
              saveRoomKeys(keys.current);
              link = { key, pub, run };
              links.current.set(conn, link);
              claim = null;
              welcome(inner.profile, true);
              return;
            }
            if (inner.t === 'hello') {
              if (inner.profile.clientId === memberId) welcome(inner.profile, true);
            } else handle(inner);
            return;
          }
          // A sealed link takes nothing in the clear (anyone could put that on it).
          if (link) return;
          if (msg.t === 'hello') {
            // An old app (or a phone without encryption): in the clear, never into a seat a key holds.
            const id = msg.profile.clientId;
            if ((memberId && memberId !== id) || !mayBe(id, undefined)) return;
            if (keys.current.guests[id] !== LEGACY) {
              keys.current.guests[id] = LEGACY;
              saveRoomKeys(keys.current);
            }
            return welcome(msg.profile, false);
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

      const tryAgain = () => {
        p.destroy();
        hostTimer.current = window.setTimeout(() => host(profile, preferredCode, attempt + 1), 2000);
      };
      p.on('error', (err) => {
        if (closed()) return;
        if (err.type === 'unavailable-id') {
          // Reopening our own room after a reload: the server may still hold the old
          // connection for a few seconds, so keep trying the same code (guests are waiting
          // on it). Otherwise someone else has this code: pick another one.
          if (preferredCode && attempt < HOST_SAME_CODE_TRIES) tryAgain();
          else host(profile);
          return;
        }
        if (err.type === 'network') {
          if (membersRef.current.length) return; // room already running; 'disconnected' handles it
          // Reopening it without a connection (a dead spot, the server restarting): the guests are waiting.
          if (preferredCode && attempt < HOST_SAME_CODE_TRIES) return tryAgain();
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
    /** Which member list this phone has. */
    let have: string | undefined;
    // Sealed to the host once its key is known (seal.ts); `heard`: the host has sent something sealed.
    let link: Link | null = null;
    let heard = false;
    /** No answer to 'hi': the host is an old app (or can't seal), so this link goes the old way, in the clear. */
    let legacy = false;
    let tries = 0;
    /** The first key that answered, while this phone waits to see whether another one does too. */
    let first: string | null = null;
    let mine: Awaited<ReturnType<typeof myKeyPair>> = null;
    const run = inOrder();
    const send = (msg: ToHost) => {
      if (!conn.open) return false;
      if (link && mine) {
        const k = link.key;
        const pub = mine.pub;
        void run(async () => {
          const x = await seal(k, msg, sealContext('to-host', roomCode, pub));
          if (conn.open) conn.send({ t: 'sealed', x } satisfies ToHost);
        });
        return true;
      }
      // In the clear only to a host that is an old app.
      if (!legacy) return false;
      conn.send(msg);
      return true;
    };
    const me = () => ({ ...profile, caps: capsWith(!!link) });
    /**
     * Only a phone with nothing to say the host seals joins the old way: a link's fingerprint, the
     * host's key from before, a key that answered, or a claim naming a key rule it out (else someone
     * who keeps the host's answers from arriving could push this phone into the clear).
     */
    const mayGoLegacy = () => !expectFp.current && !keys.current.host && first === null && p.keysClaimed(peerIdFor(roomCode)).every((k) => !k);
    const hello = () => {
      if (link) return void send({ t: 'hello', profile: me() });
      if (!legacy && mine && (++tries <= LEGACY_AFTER_TRIES || !mayGoLegacy())) return void conn.send({ t: 'hi', key: mine.pub } satisfies ToHost);
      // No encryption on this phone, or no host answered with a key: the old way, in the clear.
      legacy = true;
      conn.send({ t: 'hello', profile: me() } satisfies ToHost);
    };
    /** Two phones answered as the host: one of them isn't. Stop before this phone says who it is. */
    const twoHosts = () => {
      teardown();
      saveRoom(null);
      setStatus('error');
      setMessage(t('Two phones answered as the host of room {code}, so this phone stayed out. Join with the QR code or link from the host’s screen to be sure you reach the right phone.', { code: roomCode }));
    };
    const useKey = async (hostKey: string, fp: string) => {
      if (!mine || link || toHost.current !== conn) return;
      const k = await pairKey(mine.priv, hostKey).catch(() => null);
      if (!k || link || toHost.current !== conn) return;
      const vouched = !!expectFp.current || !!keys.current.verified;
      keys.current = { ...keys.current, code: roomCode, host: hostKey, verified: vouched };
      saveRoomKeys(keys.current);
      setHostFp(fp);
      setVerified(vouched);
      link = { key: k, pub: hostKey, run };
      hello(); // sealed: proves this phone holds its key, and says who it is
    };
    const verdictOn = (hostKey: string, fp: string, waitedOn: string | null) =>
      hostKeyVerdict(
        { expectFp: expectFp.current, trusted: keys.current.host ?? null, verified: !!keys.current.verified, claimed: p.keysClaimed(peerIdFor(roomCode)), first: waitedOn, heard },
        hostKey,
        fp,
      );
    const onKey = async (hostKey: string) => {
      const fp = await fingerprint(hostKey);
      const verdict = verdictOn(hostKey, fp, first);
      if (verdict === 'use') return useKey(hostKey, fp);
      if (verdict === 'two-hosts') {
        first = '';
        twoHosts();
      } else if (verdict === 'wait') {
        first = hostKey;
        // Meanwhile the room's claim may have come in: look again then.
        window.setTimeout(
          () =>
            void run(async () => {
              if (first !== hostKey || link || toHost.current !== conn) return;
              const again = verdictOn(hostKey, fp, null);
              if (again === 'two-hosts') twoHosts();
              else if (again === 'ignore') first = null;
              else await useKey(hostKey, fp); // 'wait' again: nothing changed meanwhile, so this is the key
            }),
          FIRST_KEY_WAIT_MS,
        );
      }
    };

    conn.on('open', () =>
      void run(async () => {
        mine = await myKeyPair();
        if (toHost.current !== conn || !conn.open) return;
        saveRoom({ role: 'guest', code: roomCode });
        retry.current.since = undefined;
        sendHost.current = send;
        hello();
        helloAgain = window.setInterval(() => !answered && hello(), HELLO_RETRY_MS);
        lobbySync = window.setInterval(() => document.visibilityState === 'visible' && send({ t: 'sync', have }), LOBBY_SYNC_MS);
        // (Open once the host lists this phone: before that nothing can be sent, on a new link too.)
        setMessage(null);
      }),
    );

    const onData = async (raw: unknown) => {
      let msg = raw as ToGuest;
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'sealed') {
        if (!link || !mine) return;
        const inner = (await unseal(link.key, msg.x, sealContext('to-guest', roomCode, mine.pub))) as ToGuest | undefined;
        if (!inner || typeof inner !== 'object' || inner.t === 'sealed' || inner.t === 'key') return;
        heard = true;
        msg = inner;
      } else if (msg.t === 'key') {
        if (!legacy && mine && !heard && isPublicKey(msg.key)) await onKey(msg.key);
        return;
      } else if (!legacy) {
        return; // a phone that seals takes nothing in the clear but the host's key
      }
      // Left, or on another link by now: what still comes in here changes nothing.
      if (toHost.current !== conn) return;
      if (msg.t === 'lobby') {
        if (!Array.isArray(msg.members)) return;
        have = hash(JSON.stringify(msg));
        if (msg.members.some((m) => m.id === profile.clientId)) {
          answered = true;
          window.clearInterval(helloAgain);
          // In the room, not just linked to it: the host may refuse this phone without a word.
          window.clearTimeout(joinTimer.current);
          everConnected.current = true;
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
        setMessage(
          msg.reason === 'removed'
            ? t('The host removed you from the room.')
            : msg.reason === 'locked'
              ? t('The host locked the room, so no new phones can join.')
              : t('The host closed the room.'),
        );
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
    /** `back`: this phone was in the room before its app started again. It waits for the host as after a lost link (scheduleRetry). */
    (roomCode: string, me: Profile, fp?: string | null, back = false) => {
      const profile = { ...me, clientId: roomId(me.clientId) };
      teardown();
      profileRef.current = profile;
      codeRef.current = roomCode;
      // The host's key, if this tab was in the room before (a reload): only that phone is the host.
      keys.current = roomKeys(roomCode);
      expectFp.current = fp ?? null;
      setHostFp(null);
      setVerified(!!keys.current.verified);
      setSeatAlert(null);
      setLockedState(false);
      if (keys.current.host) void fingerprint(keys.current.host).then((f) => codeRef.current === roomCode && setHostFp(f));
      everConnected.current = back;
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
        // (Cancelled once the host lists this phone.)
        if (peer.current !== p) return;
        const late = !back && Date.now() - started >= JOIN_GIVE_UP_MS;
        if (!p.open) {
          p.reconnect();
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
    else join(saved.code, profile, null, true);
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
          // Give the goodbye a moment to go out before the connections close (these ones: a new room may be open by then).
          const p = peer.current;
          // Someone who isn't linked right now (this app started again a moment ago, and their phone is not back yet) hears it on coming back.
          const away = Object.keys(keys.current.guests).some((id) => !guests.current.has(id));
          peer.current = null;
          guests.current.clear();
          teardown();
          window.setTimeout(() => p?.destroy(), away ? CLOSED_TELL_MS : 300);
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
        setHostFp(null);
        setVerified(false);
        setLockedState(false);
        setSeatAlert(null);
        setContested(false);
        expectFp.current = null;
        setAllMembers([]);
        setMessage(null);
        gameRef.current = null;
        setGame(null);
      },
      game,
      myId: profileRef.current?.clientId ?? null,
      fingerprint: hostFp,
      verified,
      locked,
      setLocked: (on) => {
        if (role !== 'host') return;
        keys.current.locked = on;
        saveRoomKeys(keys.current);
        setLockedState(on);
      },
      seatAlert,
      contested,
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
        // The seat is free again: that phone (or, if someone else held it, the real one) can come back in.
        delete keys.current.guests[id];
        saveRoomKeys(keys.current);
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
    [status, role, code, members, message, cheers, game, hostFp, verified, locked, seatAlert, contested, host, join, teardown, broadcastLobby, showCheers, sendOn],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRoom() {
  const room = useContext(Ctx);
  if (!room) throw new Error('useRoom must be used inside <RoomProvider>');
  return room;
}
