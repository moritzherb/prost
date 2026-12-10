import { useSyncExternalStore } from 'react';
import { cleanActive, cleanNights } from '../hub/gameNights';
import { load, save } from '../lib/storage';
import { cleanRange, type ShotRange } from './logic';

/*
 * Where Shot-o-Clock is switched on: this phone's setting (Settings), or the Game Night being
 * played (its plan's switch). A night with the switch on has its own schedule, for that night only;
 * otherwise the setting counts. In a room the host's counts for everyone (ShotOClock.tsx).
 */

export interface ShotConfig extends ShotRange {
  on: boolean;
}

const KEY = 'shot-o-clock';
/** The night (its scope) whose Shot-o-Clock was stopped from the event: it stays off for that night. */
const STOPPED = 'shot-o-clock:stopped';
const CHANGED = 'prost:shot-config';

let cached: { raw: string; config: ShotConfig } | null = null;

export function loadConfig(): ShotConfig {
  const raw = load<unknown>(KEY, null);
  const json = JSON.stringify(raw);
  if (cached?.raw === json) return cached.config;
  const config = { on: !!raw && (raw as { on?: unknown }).on === true, ...cleanRange(raw) };
  cached = { raw: json, config };
  return config;
}

const changed = () => window.dispatchEvent(new Event(CHANGED));

export function saveConfig(next: ShotConfig) {
  save(KEY, { on: next.on, ...cleanRange(next) });
  changed();
}

/** Tells `fn` whenever the setting (or the night) changes; returns a stop function. */
export function onConfigChange(fn: () => void) {
  window.addEventListener(CHANGED, fn);
  window.addEventListener('storage', fn);
  return () => {
    window.removeEventListener(CHANGED, fn);
    window.removeEventListener('storage', fn);
  };
}

export function useShotConfig() {
  return useSyncExternalStore(onConfigChange, loadConfig, loadConfig);
}

/** The Game Night being played and whether it has Shot-o-Clock: its scope (one per night started), or null. */
export function nightShot(): { scope: string; on: boolean } | null {
  const nights = cleanNights(load<unknown>('game-nights', []));
  const active = cleanActive(load<unknown>('game-night-active', null), nights);
  const night = active && nights.find((n) => n.id === active.id);
  if (!active || !night?.shot) return null;
  const scope = `night:${night.id}:${active.since ?? 0}`;
  return { scope, on: load<string | null>(STOPPED, null) !== scope };
}

/** What this phone's schedule should be now: whose it is, on or off, and how long between events. */
export function desired(): { scope: string; on: boolean; range: ShotRange; source: 'app' | 'night' } {
  const config = loadConfig();
  const night = nightShot();
  if (night) return { scope: night.scope, on: night.on, range: config, source: 'night' };
  return { scope: 'app', on: config.on, range: config, source: 'app' };
}

/** "Don't start another timer": off where it was switched on (the setting, or tonight's night). */
export function turnOff(scope: string) {
  if (scope.startsWith('night:')) {
    save(STOPPED, scope);
    changed();
  } else saveConfig({ ...loadConfig(), on: false });
}

/** Game Nights tell this when a night starts, ends or is edited (the schedule follows at once). */
export const nightChanged = changed;
