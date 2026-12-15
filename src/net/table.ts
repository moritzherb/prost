import { useCallback } from 'react';
import type { Card } from '../lib/cards';
import { useHosted, type Hosted } from './hosted';
import { SEALED_CAP, type Member } from './protocol';

/*
 * A card game whose whole state is one plain object (the same logic as on one phone), played with
 * hands kept private: the host holds the state and each phone gets it with every other player's
 * hidden cards blanked out (`mask`), sealed for that phone alone (seal.ts). A guest sends a move;
 * the host makes it for that phone's own seat, with the game's own checks, or drops it. The host's
 * own changes (dealing, the next round) are functions run on the host phone, never sent.
 */

/** A move from a phone, or the host phone's own change of the whole state. */
export type TableAct<S, M> = { k: 'move'; m: M } | { k: 'host'; f: (s: S) => S };

export interface TableGame<S, M> {
  initial: S;
  /** The move `m` by phone `from`, for that phone's own seat; null or `s` itself: not allowed. */
  move: (s: S, m: M, from: string) => S | null;
  /** What phone `id` sees: every hidden card it may not see blanked out (the deck, other hands). */
  mask: (s: S, id: string) => S;
}

/** The host's step for a table game (kept apart from React for tests). */
export function tableHosted<S, M>(t: TableGame<S, M>): Hosted<S, TableAct<S, M>, S> {
  return {
    apply: (s, a, from, host) => {
      const cur = s ?? t.initial;
      try {
        if (a?.k === 'host') return host && typeof a.f === 'function' ? a.f(cur) : null;
        if (a?.k === 'move') return t.move(cur, a.m, from);
      } catch {
        // A move that doesn't fit the game (damaged, or made up): dropped.
      }
      return null;
    },
    viewFor: (s, id) => t.mask(s ?? t.initial, id),
  };
}

export function useTable<S, M>(key: string, t: TableGame<S, M>) {
  const { view, act, room, isHost, myId, connected, waiting } = useHosted(key, tableHosted(t));
  const state = view ?? t.initial;
  /** Host: change the whole state (only the host phone can). */
  const set = useCallback((next: S | ((s: S) => S)) => act({ k: 'host', f: typeof next === 'function' ? (next as (s: S) => S) : () => next }), [act]);
  /** Any phone: a move for its own seat. */
  const move = useCallback((m: M) => act({ k: 'move', m }), [act]);
  return { state, set, move, room, isHost, myId, connected, waiting };
}

/** A card the phone may not see: only that it's there. */
export const BLANK: Card = Object.freeze({ value: 0, suit: 'spades' });
export const blank = (cards: readonly Card[]) => cards.map(() => BLANK);
/** Every hand but seat `me`'s blanked out. */
export const ownHandOnly = (hands: readonly Card[][], me: number) => hands.map((h, i) => (i === me ? h : blank(h)));

/** Phones that can play with private hands: the others have an older app (their link isn't sealed). */
export const canSeal = (m: Pick<Member, 'caps'>) => !!m.caps?.includes(SEALED_CAP);
/** A blanked card, also after it went over the network (52-card games: no real card has value 0 or less; not for ERS, whose Joker is 0). */
export const isBlank = (c: { value: number }) => c.value <= 0;
