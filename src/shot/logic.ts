import { tx } from '../i18n';

/*
 * Shot-o-Clock: after a random few minutes the whole screen turns one colour and shows its name;
 * everyone touches something of that colour. Not a game: it runs over whatever is being played.
 *
 * This is the whole state machine. It is pure and every transition is idempotent, so a repeated
 * tick, a message that arrives twice or a reload can never fire an event twice, give one event
 * two colours, or reopen an event that was closed.
 *
 *   off ──enable──▶ waiting (due set) ──tick, due passed──▶ event ──close(again)──▶ waiting
 *    ▲                 │                                      │
 *    └────disable──────┴──────────────close(stop)─────────────┘
 *
 * `scope` says whose schedule it is (this phone's setting, a Game Night, a room): a state from
 * another scope is never carried over (rescope), so an old night's timer can't fire in a new one.
 */

export type ShotColor = 'red' | 'blue' | 'green' | 'yellow' | 'purple' | 'orange' | 'pink' | 'black' | 'white';

/** Clearly different colours, each with its name (the name is what counts: never the colour alone). English; render with t(). */
export const SHOT_COLORS: { id: ShotColor; name: string; bg: string; ink: string }[] = [
  { id: 'red', name: tx('RED'), bg: '#e8202a', ink: '#ffffff' },
  { id: 'blue', name: tx('BLUE'), bg: '#1f5fe0', ink: '#ffffff' },
  { id: 'green', name: tx('GREEN'), bg: '#1aa64a', ink: '#ffffff' },
  { id: 'yellow', name: tx('YELLOW'), bg: '#ffd60a', ink: '#14150f' },
  { id: 'purple', name: tx('PURPLE'), bg: '#7b2fd0', ink: '#ffffff' },
  { id: 'orange', name: tx('ORANGE'), bg: '#ff7a00', ink: '#14150f' },
  { id: 'pink', name: tx('PINK'), bg: '#ff4fa3', ink: '#14150f' },
  { id: 'black', name: tx('BLACK'), bg: '#0b0b0b', ink: '#ffffff' },
  { id: 'white', name: tx('WHITE'), bg: '#ffffff', ink: '#14150f' },
];
export const colorOf = (id: ShotColor) => SHOT_COLORS.find((c) => c.id === id) ?? SHOT_COLORS[0];

/** Minutes between events: the shortest and longest the setting allows, and the default range. */
export const MIN_MINUTES = 1;
export const MAX_MINUTES = 60;
export const DEFAULT_RANGE = { min: 3, max: 8 } as const;

export interface ShotRange {
  min: number;
  max: number;
}

export interface ShotEvent {
  id: string;
  color: ShotColor;
  /** When it came due (ms since 1970, on the phone that runs the schedule). */
  at: number;
}

export interface ShotState {
  scope: string;
  on: boolean;
  min: number;
  max: number;
  /** When the next event comes due (ms since 1970), while waiting. */
  due: number | null;
  event: ShotEvent | null;
  /** The last event's colour: the next one is never the same. */
  last: ShotColor | null;
}

/**
 * A usable range from anything (a setting, another phone): whole minutes within the limits, the
 * shorter first, and never one fixed length (the longest is at least a minute more than the
 * shortest, so it can't come round like clockwork).
 */
export function cleanRange(raw: unknown): ShotRange {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const num = (x: unknown, d: number) => (Number.isFinite(Number(x)) ? Math.round(Number(x)) : d);
  const clamp = (n: number) => Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, n));
  let min = clamp(num(r.min, DEFAULT_RANGE.min));
  let max = clamp(num(r.max, DEFAULT_RANGE.max));
  if (min > max) [min, max] = [max, min];
  if (max === min) {
    if (max < MAX_MINUTES) max += 1;
    else min -= 1;
  }
  return { min, max };
}

export const initial = (scope: string, range: ShotRange = DEFAULT_RANGE): ShotState => ({ scope, on: false, ...cleanRange(range), due: null, event: null, last: null });

/** When the next event comes due: a random moment between min and max minutes from now. */
export const nextDue = (now: number, range: ShotRange, rand: () => number) => now + Math.round((range.min + rand() * (range.max - range.min)) * 60_000);

/** A colour other than the last one. */
export function pickColor(last: ShotColor | null, rand: () => number): ShotColor {
  const pool = SHOT_COLORS.filter((c) => c.id !== last);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))].id;
}

/** On, with this range. Already on with it: nothing changes (the time already set stays). */
export function enable(s: ShotState, range: ShotRange, now: number, rand: () => number): ShotState {
  const r = cleanRange(range);
  if (s.on && s.min === r.min && s.max === r.max) return s;
  // An event showing stays (closing it schedules the next one); else the next one, from now.
  return { ...s, on: true, ...r, due: s.event ? null : nextDue(now, r, rand) };
}

/** Off: nothing scheduled, and an event showing goes. */
export function disable(s: ShotState): ShotState {
  if (!s.on && !s.event && s.due == null) return s;
  return { ...s, on: false, due: null, event: null };
}

/** The time has come: the event, with its id and colour. Not due, or one showing already: nothing. */
export function tick(s: ShotState, now: number, rand: () => number, newId: () => string): ShotState {
  if (!s.on || s.event || s.due == null || now < s.due) return s;
  const color = pickColor(s.last, rand);
  return { ...s, due: null, event: { id: newId(), color, at: s.due }, last: color };
}

/**
 * The event is closed: another one in a few minutes (`again`), or Shot-o-Clock off. For an event
 * that isn't the one showing (closed already, a message from before): nothing.
 */
export function close(s: ShotState, eventId: string, again: boolean, now: number, rand: () => number, range?: ShotRange): ShotState {
  if (!s.event || s.event.id !== eventId) return s;
  // Another one: with the earliest and latest picked as it was closed (else the same as before).
  const r = range ? cleanRange(range) : { min: s.min, max: s.max };
  return again ? { ...s, ...r, event: null, due: nextDue(now, r, rand) } : { ...s, on: false, event: null, due: null };
}

/** A different schedule (another night, a room): starts over, nothing of the old one kept but its range. */
export function rescope(s: ShotState, scope: string): ShotState {
  return s.scope === scope ? s : initial(scope, s);
}

/**
 * A schedule that wasn't looked after for a while (this phone was in a room, where the host's
 * schedule counts): a time that passed meanwhile starts over from now instead of firing at once.
 */
export function resumeAfter(s: ShotState, away: number, now: number, rand: () => number): ShotState {
  if (!s.on || s.event || s.due == null || s.due > away) return s;
  return { ...s, due: nextDue(now, s, rand) };
}

const COLORS = new Set(SHOT_COLORS.map((c) => c.id));
const isColor = (x: unknown): x is ShotColor => typeof x === 'string' && COLORS.has(x as ShotColor);

/** A state from storage or another phone, made safe (damaged: off). */
export function cleanState(raw: unknown, scope: string): ShotState {
  if (!raw || typeof raw !== 'object') return initial(scope);
  const r = raw as Record<string, unknown>;
  if (r.scope !== scope) return initial(scope, cleanRange(r));
  const ev = r.event && typeof r.event === 'object' ? (r.event as Record<string, unknown>) : null;
  const event = ev && typeof ev.id === 'string' && ev.id && isColor(ev.color) && Number.isFinite(ev.at) ? { id: ev.id.slice(0, 40), color: ev.color, at: Number(ev.at) } : null;
  const due = Number.isFinite(r.due) && r.due !== null ? Number(r.due) : null;
  return { scope, on: r.on === true, ...cleanRange(r), due: r.on === true && !event ? due : null, event: r.on === true ? event : null, last: isColor(r.last) ? r.last : null };
}
