import { useCallback, useEffect, useRef, useState } from 'react';
import { load, save } from '../lib/storage';
import { useRoom } from './RoomProvider';
import { savedFor } from './saved';
import { useFreshMoves, useMoveNumbers, useQueuedSend, useResync } from './sync';
import { RULES_CAP } from './protocol';

/*
 * One state shared by every phone in the room, for turn-based games whose whole state is a plain
 * object (the same game logic as on one phone). The host keeps the truth. A guest changes it right
 * away on its own screen and sends the new state along with the version it was made from; the host
 * takes it only if nothing else happened in between, otherwise the guest gets the host's state back.
 */

interface Box<S> {
  s: S;
  /** Counts up with every change, so a change made from an old state can be told apart. */
  v: number;
  /** Which game this is: the same after a reload of the host, another one for the next game. */
  r?: string;
}

type Msg<S> =
  | {
      g: string;
      type: 'state';
      s: S;
      v: number;
      /** The guest's last move the host has dealt with. */
      ack: number;
      /** This run of the host's game (new after a reload): versions only compare within one. */
      e?: string;
      /** The game (Box). */
      r?: string;
    }
  /**
   * `r`: the game the move is for. `on`: the move before it, if the host had not confirmed that one
   * yet, so `base` counts this phone's own state. (Older apps say neither.)
   */
  | { g: string; type: 'set'; s: S; base: number; n: number; r?: string; on?: number }
  | { g: string; type: 'sync' };

export type SetShared<S> = (next: S | ((prev: S) => S)) => void;

/**
 * A guest's move made from an older state than the host's: the game's way to make the same move on
 * the host's current state (`base` is the state the guest made it from, `next` what came of it), or
 * null when that move no longer makes sense. Without it such a move is turned down.
 */
export type Rebase<S> = (cur: S, base: S, next: S, fromId: string) => S | null;

/** How many of its last states the host keeps, to make a late guest move on the current one. */
const HISTORY = 64;

/**
 * Guest: may it show this state from the host? Not one older than the newest it has had from the
 * same run of the host's game: messages can come late or twice (two servers, a resend, a resync
 * answer overtaken by a newer state), and an older one would put the table back a move.
 */
export function freshState(seen: { e: string; v: number } | null, e: string | undefined, v: number) {
  if (typeof e !== 'string' || !seen || seen.e !== e) return true;
  return v >= seen.v;
}

/**
 * Host: what to do with a guest's new state. Taken as it is when made from the current state, else
 * made again on the current state by `rebase` (when the game has it and the guest's starting state
 * is still known). `check` is the game's own check of the result.
 */
export function hostTakes<S>(
  cur: { s: S; v: number },
  msg: { s: S; base: number },
  fromId: string,
  history: ReadonlyMap<number, S>,
  check: (next: S) => boolean,
  rebase?: Rebase<S>,
): S | null {
  if (msg.base === cur.v) return check(msg.s) ? msg.s : null;
  if (!rebase || !history.has(msg.base)) return null;
  const next = rebase(cur.s, history.get(msg.base) as S, msg.s, fromId);
  return next != null && next !== cur.s && check(next) ? next : null;
}

/**
 * Host: a guest's new state, made on the hidden view it was sent (`sent`), with the hidden parts put
 * back from the real state it was made from (`real`). Only what the guest left exactly as it was sent
 * comes back; anything it changed stays as it sent it (and the game's check then sees that).
 */
export function restoreHidden(real: unknown, sent: unknown, next: unknown): unknown {
  if (JSON.stringify(next) === JSON.stringify(sent)) return real;
  if (Array.isArray(next) && Array.isArray(sent) && Array.isArray(real) && next.length === sent.length && sent.length === real.length) {
    return next.map((x, i) => restoreHidden(real[i], sent[i], x));
  }
  const isObj = (o: unknown): o is Record<string, unknown> => !!o && typeof o === 'object' && !Array.isArray(o);
  if (isObj(next) && isObj(sent) && isObj(real)) {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(next)) out[k] = k in sent && k in real ? restoreHidden(real[k], sent[k], next[k]) : next[k];
    return out;
  }
  return next;
}

/**
 * May the host take this state from a guest? With `rulesOf` (a game with Premium rules), a guest
 * may never change or drop the rules, and while a game has custom rules only a phone that can play
 * them may move (an older app would run the classic logic on it). Without `rulesOf`, always.
 */
export function acceptsGuest<S>(cur: S, next: S, caps: string[] | undefined, rulesOf?: (s: S) => unknown, cap: string = RULES_CAP) {
  if (!rulesOf) return true;
  const rules = rulesOf(cur);
  if (JSON.stringify(rulesOf(next) ?? null) !== JSON.stringify(rules ?? null)) return false;
  return rules == null || !!caps?.includes(cap);
}

/**
 * `key` tells this game's messages apart (and names its saved copy on the host, so a reloaded host
 * phone carries on where it was). `guestMove`, when given, is the game's own check of a guest's new
 * state: only a move that guest may make, built from the host's current state, is taken.
 */
export function useShared<S>(
  key: string,
  initial: S,
  rulesOf?: (s: S) => unknown,
  cap?: string,
  guestMove?: (cur: S, next: S, fromId: string) => boolean,
  rebase?: Rebase<S>,
  /** What phone `id` may see of the state (hidden cards blanked); without it, the whole state. */
  hide?: (s: S, id: string) => S,
) {
  const room = useRoom();
  const isHost = room.role === 'host';
  const myId = room.myId ?? '';
  const { onGame, sendTo, sendToHost, members, code } = room;
  const isMsg = (d: unknown): d is Msg<S> => typeof d === 'object' && d !== null && (d as Msg<S>).g === key;

  const storeKey = `${key}:shared`;
  // The host's saved copy (after a reload, or coming back to the game), read right away.
  const [box, setBoxState] = useState<Box<S>>(() => savedFor<Box<S>>(storeKey, 'box', isHost, code) ?? { s: initial, v: 0, r: isHost ? Math.random().toString(36).slice(2, 10) : undefined });
  // Messages can arrive faster than React renders: always build on the latest state.
  const boxRef = useRef(box);
  // Host: its last states by version, for a guest move made from one of them (see Rebase).
  const history = useRef(new Map<number, S>([[box.v, box.s]]));
  const setBox = useCallback((b: Box<S>) => {
    boxRef.current = b;
    setBoxState(b);
    const h = history.current;
    h.set(b.v, b.s);
    if (h.size > HISTORY) h.delete(h.keys().next().value as number);
  }, []);

  /* ---------- Host ---------- */
  /** Each guest's last move dealt with, saved with the game: none is made twice after a reload. */
  const [known] = useState(() => savedFor<Record<string, number>>(storeKey, 'acks', isHost, code));
  const acks = useRef(new Map<string, number>(Object.entries(known ?? {})));
  const [epoch] = useState(() => Math.random().toString(36).slice(2, 10));
  const fresh = useFreshMoves(known);
  /** Each guest's last move that was turned down. */
  const refused = useRef(new Map<string, number>());
  const restored = useRef(isHost && !!code);
  useEffect(() => {
    if (!isHost || !code || restored.current) return;
    restored.current = true;
    const saved = load<{ code: string; box: Box<S> } | null>(storeKey, null);
    if (saved?.code === code) setBox(saved.box);
  }, [isHost, code, storeKey, setBox]);
  useEffect(() => {
    if (isHost && code && restored.current) save(storeKey, { code, box, acks: Object.fromEntries(acks.current) });
  }, [isHost, code, storeKey, box]);

  const stateFor = useCallback(
    (id: string): Msg<S> => ({ g: key, type: 'state', s: hide ? hide(boxRef.current.s, id) : boxRef.current.s, v: boxRef.current.v, ack: acks.current.get(id) ?? 0, e: epoch, r: boxRef.current.r }),
    [key, epoch, hide],
  );

  // Everyone gets every new state (and whoever just came online, the current one).
  useEffect(() => {
    if (!isHost) return;
    for (const m of members) if (m.id !== myId && m.online) sendTo(m.id, stateFor(m.id));
  }, [isHost, box, members, myId, sendTo, stateFor]);

  useEffect(() => {
    if (!isHost) return;
    return onGame((data, fromId) => {
      if (!isMsg(data) || !fromId) return;
      if (data.type === 'sync') return sendTo(fromId, stateFor(fromId));
      if (data.type !== 'set' || !fresh(fromId, data.n)) return;
      acks.current.set(fromId, data.n);
      const cur = boxRef.current;
      const refuse = () => {
        refused.current.set(fromId, data.n);
        sendTo(fromId, stateFor(fromId));
      };
      // Meant for an earlier game, or built on a move that was turned down: its version number says
      // nothing about the state here, even when it is the same number.
      if ((data.r && data.r !== cur.r) || (data.on != null && data.on === refused.current.get(fromId))) return refuse();
      const caps = members.find((m) => m.id === fromId)?.caps;
      // A state the host can't take (rules changed, or an older app in a custom game), or a move this
      // guest may not make: checked on what the host would end up with.
      const check = (next: S) => acceptsGuest(cur.s, next, caps, rulesOf, cap) && (!guestMove || guestMove(cur.s, next, fromId));
      // Made on what this phone was sent: the hidden cards come back from the state it was made from.
      const base = data.base === cur.v ? cur.s : history.current.get(data.base);
      if (hide && base === undefined) return refuse();
      const msg = hide ? { ...data, s: restoreHidden(base, hide(base as S, fromId), data.s) as S } : data;
      const next = hostTakes(cur, msg, fromId, history.current, check, rebase);
      if (next != null) setBox({ ...cur, s: next, v: cur.v + 1 });
      // Turned down: this phone gets the real one back.
      else refuse();
    });
    // isMsg only depends on key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, onGame, sendTo, stateFor, fresh, setBox, members, guestMove, rebase, hide]);

  /* ---------- Guest ---------- */
  const nextMove = useMoveNumbers();
  const lastSent = useRef(0);
  // The latest move the host hasn't confirmed yet: sent again with every resync, so a move made
  // while the host was away (reloading, on another screen) still gets there.
  const pending = useRef<(Msg<S> & { type: 'set' }) | null>(null);
  const queued = useQueuedSend(sendToHost);
  // The newest version this phone has had from the host (in that run of its game).
  const seen = useRef<{ e: string; v: number } | null>(null);
  useEffect(() => {
    if (isHost) return;
    return onGame((data) => {
      if (!isMsg(data) || data.type !== 'state') return;
      // Late or twice: never back to an older state.
      if (!freshState(seen.current, data.e, data.v)) return;
      if (typeof data.e === 'string') seen.current = { e: data.e, v: data.v };
      // Still waiting for the host to hear this phone's latest move: keep showing it (it's sent
      // again with the next resync). Only then: a host that reloaded has forgotten the moves it confirmed.
      if (pending.current && data.ack < lastSent.current) return;
      pending.current = null;
      const cur = boxRef.current;
      if (data.v === cur.v && data.r === cur.r && JSON.stringify(data.s) === JSON.stringify(cur.s)) return;
      setBox({ s: data.s, v: data.v, r: data.r });
    });
    // isMsg only depends on key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, onGame, setBox]);
  const ask = useCallback(() => {
    if (pending.current) sendToHost(pending.current);
    sendToHost({ g: key, type: 'sync' } satisfies Msg<S>);
  }, [sendToHost, key]);
  useResync(!isHost, ask);

  const set: SetShared<S> = useCallback(
    (next) => {
      const cur = boxRef.current;
      const s = typeof next === 'function' ? (next as (prev: S) => S)(cur.s) : next;
      if (s === cur.s) return;
      setBox({ ...cur, s, v: cur.v + 1 });
      if (isHost) return;
      const n = nextMove();
      lastSent.current = n;
      const msg: Msg<S> & { type: 'set' } = { g: key, type: 'set', s, base: cur.v, n, r: cur.r, on: pending.current?.n };
      pending.current = msg;
      queued(msg);
    },
    [isHost, key, nextMove, queued, setBox],
  );

  return { state: box.s, set, room, isHost, myId };
}
