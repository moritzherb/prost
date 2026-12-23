import { useCallback, useEffect, useRef, useState } from 'react';
import { load, save } from '../lib/storage';
import { useRoom } from './RoomProvider';
import { savedFor } from './saved';
import { freshState } from './shared';
import { useChanged, useFreshMoves, useMoveNumbers, useResync } from './sync';

/*
 * Room games with private hands. Only the host phone holds the whole game (the deck and every
 * hand). Each phone gets its own view of it, made by the game's `viewFor`, so a hand never reaches
 * another phone, not even hidden in the data. A guest sends what it wants to do (an action); the
 * host checks it with the game's `apply` and sends everyone their new view. The same pattern as
 * Hose Runter, for any game.
 */

type Msg<A, V> =
  | {
      g: string;
      type: 'view';
      view: V;
      /** Counts up with every change of the host's game, within one run of it (`e`). */
      v: number;
      e: string;
      /** The guest's last action the host has dealt with. */
      ack?: number;
      /** Which game this is: the same after a reload of the host, another one for the next game. */
      r?: string;
    }
  /** `r`: the game the action is for (older apps don't say). */
  | { g: string; type: 'act'; a: A; n: number; r?: string }
  | { g: string; type: 'sync' };

/** What a game needs: its next state after an action (null: not allowed), and what one phone sees. */
export interface Hosted<S, A, V> {
  /** The action `a` from phone `from` (`host`: it's the host phone). Never changes `s`. */
  apply: (s: S | null, a: A, from: string, host: boolean) => S | null;
  /** What phone `id` may see of the game. Must leave out every other player's hidden cards and the deck. */
  viewFor: (s: S | null, id: string) => V;
}

interface Box<S> {
  s: S | null;
  v: number;
  r?: string;
}

/** Host: whether an action changes the game, and the new box. Kept apart from React for tests. */
export function hostStep<S, A, V>(game: Hosted<S, A, V>, box: Box<S>, a: A, from: string, host: boolean): Box<S> | null {
  const next = game.apply(box.s, a, from, host);
  return next == null || next === box.s ? null : { ...box, s: next, v: box.v + 1 };
}

export function useHosted<S, A, V>(key: string, game: Hosted<S, A, V>) {
  const room = useRoom();
  const isHost = room.role === 'host';
  const myId = room.myId ?? '';
  const { onGame, sendTo, sendToHost, members, code } = room;
  const isMsg = (d: unknown): d is Msg<A, V> => typeof d === 'object' && d !== null && (d as Msg<A, V>).g === key;
  const gameRef = useRef(game);
  gameRef.current = game;

  /* ---------- Host ---------- */
  const storeKey = `${key}:hosted`;
  const [box, setBoxState] = useState<Box<S>>(() => savedFor<Box<S>>(storeKey, 'box', isHost, code) ?? { s: null, v: 0, r: Math.random().toString(36).slice(2, 10) });
  const boxRef = useRef(box);
  const setBox = useCallback((b: Box<S>) => {
    boxRef.current = b;
    setBoxState(b);
  }, []);
  const [epoch] = useState(() => Math.random().toString(36).slice(2, 10));
  const restored = useRef(isHost && !!code);
  // The game survives a reload of the host phone (the room reopens with the same code).
  useEffect(() => {
    if (!isHost || !code || restored.current) return;
    restored.current = true;
    const saved = load<{ code: string; box: Box<S> } | null>(storeKey, null);
    if (saved?.code === code) setBox(saved.box);
  }, [isHost, code, storeKey, setBox]);
  useEffect(() => {
    if (isHost && code && restored.current) save(storeKey, { code, box, acks: Object.fromEntries(acks.current) });
  }, [isHost, code, storeKey, box]);

  /** Each guest's last action dealt with, saved with the game: none is played twice after a reload. */
  const [known] = useState(() => savedFor<Record<string, number>>(storeKey, 'acks', isHost, code));
  const acks = useRef(new Map<string, number>(Object.entries(known ?? {})));
  const viewMsg = useCallback(
    (id: string): Msg<A, V> => ({ g: key, type: 'view', view: gameRef.current.viewFor(boxRef.current.s, id), v: boxRef.current.v, e: epoch, ack: acks.current.get(id), r: boxRef.current.r }),
    [key, epoch],
  );
  useEffect(() => {
    if (!isHost) return;
    for (const m of members) if (m.id !== myId && m.online) sendTo(m.id, viewMsg(m.id));
  }, [isHost, box, members, myId, sendTo, viewMsg]);

  const fresh = useFreshMoves(known);
  useEffect(() => {
    if (!isHost) return;
    return onGame((data, fromId) => {
      if (!isMsg(data) || !fromId) return;
      if (data.type === 'act') {
        // One that waited for a connection may come when the next game is on: heard, but not played.
        if (fresh(fromId, data.n) && (!data.r || data.r === boxRef.current.r)) {
          const next = hostStep(gameRef.current, boxRef.current, data.a, fromId, false);
          if (next) setBox(next);
        }
        acks.current.set(fromId, Math.max(acks.current.get(fromId) ?? 0, data.n));
      }
      // Answered straight away (with the action confirmed), also when it changed nothing.
      if (data.type === 'act' || data.type === 'sync') sendTo(fromId, viewMsg(fromId));
    });
    // isMsg only depends on key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, onGame, sendTo, fresh, setBox, viewMsg]);

  /* ---------- Guest ---------- */
  const [guestView, setGuestView] = useState<V | null>(null);
  const take = useChanged(setGuestView);
  const seen = useRef<{ e: string; v: number } | null>(null);
  const nextMove = useMoveNumbers();
  // An action is sent again until the host confirms it; the host applies each one only once.
  const pending = useRef<{ a: A; n: number; r?: string; timer?: number } | null>(null);
  const run = useRef<string | undefined>(undefined);
  const [waiting, setWaiting] = useState(false);
  const clearPending = useCallback(() => {
    window.clearTimeout(pending.current?.timer);
    pending.current = null;
    setWaiting(false);
  }, []);
  useEffect(() => () => window.clearTimeout(pending.current?.timer), []);
  const sendPending = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    window.clearTimeout(p.timer);
    sendToHost({ g: key, type: 'act', a: p.a, n: p.n, r: p.r } satisfies Msg<A, V>);
    p.timer = window.setTimeout(sendPending, 2500);
  }, [sendToHost, key]);
  useEffect(() => {
    if (isHost) return;
    return onGame((data) => {
      if (!isMsg(data) || data.type !== 'view') return;
      if (pending.current && data.ack != null && data.ack >= pending.current.n) clearPending();
      // Late or twice: never back to an older view.
      if (!freshState(seen.current, data.e, data.v)) return;
      seen.current = { e: data.e, v: data.v };
      run.current = data.r;
      take(data.view);
    });
    // isMsg only depends on key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, onGame, take, clearPending]);
  const ask = useCallback(() => sendToHost({ g: key, type: 'sync' } satisfies Msg<A, V>), [sendToHost, key]);
  useResync(!isHost, ask);
  useEffect(() => {
    if (!isHost && room.status === 'open') sendPending();
  }, [isHost, room.status, sendPending]);

  const act = useCallback(
    (a: A) => {
      if (isHost) {
        const next = hostStep(gameRef.current, boxRef.current, a, myId, true);
        if (next) setBox(next);
        return;
      }
      clearPending();
      pending.current = { a, n: nextMove(), r: run.current };
      setWaiting(true);
      sendPending();
    },
    [isHost, myId, setBox, clearPending, nextMove, sendPending],
  );

  const view = isHost ? game.viewFor(box.s, myId) : guestView;
  const connected = isHost || room.status === 'open';
  return { view, act, room, isHost, myId, connected, waiting };
}
