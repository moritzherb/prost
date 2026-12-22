import { useEffect, useState } from 'react';

const PREFIX = 'prost:';

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function save<T>(key: string, value: T) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Private mode or full storage – the app still works, it just forgets.
  }
}

/** Is a Game Night being played (a plan of the planner running)? Cheap enough to ask at every render. */
export function nightRunning(): boolean {
  const active = load<{ id?: unknown } | null>('game-night-active', null);
  const nights = load<{ id?: unknown }[]>('game-nights', []);
  return !!active && Array.isArray(nights) && nights.some((n) => n?.id === active.id);
}

/** useState that survives a page reload (and a drunk thumb closing the tab). */
export function usePersistentState<T>(key: string, fallback: T, clean?: (raw: unknown) => T) {
  // `clean` turns whatever is stored (maybe damaged, maybe from an old version) into a usable value.
  const [value, setValue] = useState<T>(() => {
    const raw = load<unknown>(key, fallback);
    try {
      return clean ? clean(raw) : (raw as T);
    } catch {
      return fallback;
    }
  });
  useEffect(() => save(key, value), [key, value]);
  return [value, setValue] as const;
}

/** Rules, modes, options and a running game's state: gone when the game is quit, so the next one starts classic. */
const SETUP_KEYS = [
  'five-thousand-rules', 'five-thousand-teams', 'maexchen-house', 'maexchen-scoring', 'number-flip-setup',
  'schweinerei-rules', 'schweinerei-challenge', 'kings-cup-setup', 'klatschen-deck', 'ftd:rules', 'party-settings',
  // Games that keep their running state so a reload carries on: quit, and the next one is a new game.
  'quiz-board:game', 'geo-bee:game', 'titanic:game', 'dice-roulette:game', 'spin-bottle:board',
  'double-trouble:game',
];
export function forgetSetups() {
  try {
    const gone: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX) && (k.endsWith(':setup') || k.endsWith(':lives') || SETUP_KEYS.includes(k.slice(PREFIX.length)))) gone.push(k);
    }
    gone.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Storage blocked: nothing was kept anyway.
  }
}
