import { createContext, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { buzz } from './fx';

/** Who's on, as the bar over a game shows them on a clean table. */
export interface TurnPlayer {
  name: string;
  avatar: string;
  color: string;
  photo?: string;
}

/**
 * Whether the game is being played (not its setup screen, where a clean table changes nothing, so
 * the bar has no switch for it). Set by the game; one that never says is always being played.
 */
export const PlayingContext = createContext<(on: boolean | null) => void>(() => {});

export function usePlaying(on: boolean) {
  const set = useContext(PlayingContext);
  useEffect(() => set(on), [set, on]);
  useEffect(() => () => set(null), [set]);
}

/**
 * Whether the game shows its end screen: the bar then has neither the clean-table switch nor the
 * rules (nothing left to look up or clear away). Set by Finished (`end`) or a game's end screen.
 */
export const EndedContext = createContext<(on: boolean) => void>(() => {});

export function useEnded(on = true) {
  const set = useContext(EndedContext);
  // Before the first paint: the bar and the screen's room change in the same frame the end screen comes,
  // not a few frames after it (when the end screen had already been drawn once with the rules button).
  useLayoutEffect(() => {
    set(on);
    return () => set(false);
  }, [set, on]);
}

/**
 * The crew button in the bar: only on a game's setup menu (who deals, the stakes, the mode …), to
 * add someone before it starts; never while it's being played. 'crew': the players on this phone;
 * 'room': a room game whose players are the phones in the room (its code to join).
 */
export type CrewButton = 'crew' | 'room' | null;
export const CrewButtonContext = createContext<(kind: CrewButton) => void>(() => {});

export function useCrewButton(kind: CrewButton) {
  const set = useContext(CrewButtonContext);
  useEffect(() => set(kind), [set, kind]);
  useEffect(() => () => set(null), [set]);
}

/**
 * A "start over" button in the bar, left of the rules: a game that has one hands in what it does (null:
 * none, as on an end screen). Always the latest function runs; the bar is told only when there is one.
 */
export const ResetContext = createContext<(run: (() => void) | null) => void>(() => {});

export function useResetButton(run: (() => void) | null) {
  const set = useContext(ResetContext);
  const latest = useRef(run);
  latest.current = run;
  const on = run != null;
  useEffect(() => {
    set(on ? () => latest.current?.() : null);
    return () => set(null);
  }, [set, on]);
}

/**
 * A turn kept as a place in the crew, in a game whose crew can change while it's played: the player
 * on turn stays on when someone before them leaves (if they leave themself, the next one still here
 * is on; several can leave at once: the crew sheet hands its changes over when it closes).
 */
export function useTurnStays(ids: string[], turn: number, set: (turn: number) => void) {
  const before = useRef(ids);
  useLayoutEffect(() => {
    const was = before.current;
    const at = was.map((_, i) => ids.indexOf(was[(turn + i) % was.length])).find((i) => i >= 0) ?? -1;
    before.current = ids;
    if (at >= 0 && at !== turn % ids.length) set(at);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the crew changes
  }, [ids.join()]);
}

/** Set by the game, shown by the bar around it (see GameBar). */
export const TurnContext = createContext<(p: TurnPlayer | null) => void>(() => {});

/**
 * A game names who's on (null: nobody in particular, e.g. between rounds). With a clean table the
 * game's own line saying so is hidden, so the bar over it shows a small bubble instead.
 */
export function useTurnBubble(p: TurnPlayer | null | undefined) {
  const set = useContext(TurnContext);
  const { name, avatar, color, photo } = p ?? {};
  useEffect(() => {
    set(name != null && avatar != null && color != null ? { name, avatar, color, photo } : null);
  }, [set, name, avatar, color, photo]);
  // Leaving the game (or a part of it that names someone): nobody.
  useEffect(() => () => set(null), [set]);
}

/**
 * On your own phone (a game played on everyone's): the moment it becomes your turn, the phone
 * vibrates, so you notice with it lying on the table. Not again while it stays yours.
 */
export function useYourTurn(mine: boolean) {
  const was = useRef(false);
  useEffect(() => {
    if (mine && !was.current) buzz([30, 70, 30]);
    was.current = mine;
  }, [mine]);
}

/** A button a game puts in the bar over it: options (next to the quit button) or undo (by the rules). */
export interface BarButton {
  label: string;
  icon: 'options' | 'undo';
  run: () => void;
}

export const BarContext = createContext<(id: 'options' | 'undo', b: BarButton | null) => void>(() => {});

/** Show a button in the game's bar (null: none). Its action can change freely; the button stays put. */
export function useBarButton(id: 'options' | 'undo', b: BarButton | null) {
  const set = useContext(BarContext);
  const latest = useRef(b?.run);
  latest.current = b?.run;
  const on = b != null;
  const label = b?.label;
  const icon = b?.icon;
  useEffect(() => {
    if (!on || label == null || icon == null) return set(id, null);
    set(id, { label, icon, run: () => latest.current?.() });
    return () => set(id, null);
  }, [set, id, on, label, icon]);
}
