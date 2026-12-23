import { fairIndex } from '../../lib/random';

/*
 * Geography Bee: a place is named, everyone puts a pin on the map, the closest pins score most.
 *
 * World mode names a country: a pin inside it is 0 km off, else the distance to its nearest border.
 * Country mode names a city: the great-circle distance to it.
 *
 * Points per round: MAX × e^(−d / s), so a perfect pin gets 5000 and every extra `s` kilometres keeps
 * about 37% (1/e) of what's left. s is 2000 km on the world map; on a country map it's a tenth of the
 * country's diagonal (at least 20 km), so a big country isn't harder than a small one.
 */

export const MAX_POINTS = 5000;
export const WORLD_SCALE_KM = 2000;
export const MIN_ROUNDS = 3;
export const MAX_ROUNDS = 10;
export const DEFAULT_ROUNDS = 5;
const EARTH_KM = 6371.0088;

export interface Text {
  en: string;
  de: string;
}
export interface WorldCountry extends Text {
  id: string;
  /** Asked about (big enough to be fair); every country is drawn. */
  ask: boolean;
  /** Outer rings, flat [lon, lat, lon, lat, …] × k. */
  r: number[][];
}
export interface WorldData {
  k: number;
  c: WorldCountry[];
}
export interface City extends Text {
  lat: number;
  lon: number;
}
export interface CountryMap extends Text {
  /** The part of the map shown: west, south, east, north (degrees). */
  box: [number, number, number, number];
  r: number[][];
  cities: City[];
}
export interface CountriesData {
  k: number;
  c: Record<string, CountryMap>;
}

export interface Point {
  lat: number;
  lon: number;
}

/** The capitals of the countries the world map asks about, and the biggest cities. */
export interface PlacesData {
  capitals: Record<string, City>;
  cities: City[];
}

/** What a game asks about, besides one country's cities (whose mode is the country's id). */
export const CATEGORIES = ['world', 'capitals', 'cities'] as const;
export type Category = (typeof CATEGORIES)[number];

const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in km (haversine). */
export function haversine(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Is the point inside one of the rings (even-odd rule)? */
export function inside(p: Point, rings: number[][], k: number): boolean {
  const x = p.lon * k;
  const y = p.lat * k;
  for (const r of rings) {
    let hit = false;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i];
      const yi = r[i + 1];
      const xj = r[j];
      const yj = r[j + 1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    if (hit) return true;
  }
  return false;
}

/**
 * Distance in km from a point to the nearest border of the rings (0 inside). Each border segment
 * is measured on a flat map centred on the point (fine for the few hundred km where it matters;
 * farther away the error stays small next to the distance itself).
 */
export function distanceToShape(p: Point, rings: number[][], k: number): number {
  if (inside(p, rings, k)) return 0;
  const kx = (Math.PI / 180) * EARTH_KM * Math.cos(rad(p.lat));
  const ky = (Math.PI / 180) * EARTH_KM;
  const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
  let best = Infinity;
  let bestAt: Point | null = null;
  for (const r of rings) {
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      const ax = wrap(r[i] / k - p.lon) * kx;
      const ay = (r[i + 1] / k - p.lat) * ky;
      const bx = wrap(r[j] / k - p.lon) * kx;
      const by = (r[j + 1] / k - p.lat) * ky;
      const dx = bx - ax;
      const dy = by - ay;
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < best) {
        best = d;
        bestAt = { lon: r[i] / k + (t * (r[j] - r[i])) / k, lat: r[i + 1] / k + (t * (r[j + 1] - r[i + 1])) / k };
      }
    }
  }
  // Far off, the flat map stretches: the true distance to the nearest border point found.
  return bestAt && best > 500 ? haversine(p, bestAt) : best;
}

export const points = (km: number, scaleKm: number) => Math.round(MAX_POINTS * Math.exp(-Math.max(0, km) / scaleKm));

/** The scale of a country map: a tenth of its diagonal, at least 20 km. */
export function countryScale(box: [number, number, number, number]) {
  const [w, s, e, n] = box;
  return Math.max(20, haversine({ lat: s, lon: w }, { lat: n, lon: e }) / 10);
}

/* ---------------- The game ---------------- */

export interface Contestant {
  id: string;
  name: string;
  color: string;
}

/** What a round asks: a country (world mode) or a city (country mode). */
export interface Target {
  /** World: the country's id. Capitals: the country the capital belongs to. */
  country?: string;
  /** Capitals: the country's name, since the question is "the capital of …". */
  of?: Text;
  /** Country mode: the city itself (kept whole, so an old game reads the same after a data update). */
  city?: City;
  name: Text;
}

export interface Scored extends Point {
  km: number;
  pts: number;
}

export interface Geo {
  /** 'world', 'capitals', 'cities' (the biggest in the world), or the id of a country map. */
  mode: string;
  rounds: Target[];
  /** The round being played (index). */
  at: number;
  players: Contestant[];
  /** This round's pins (confirmed). */
  guesses: Record<string, Point>;
  /** Finished rounds, each player's scored pin. */
  results: Record<string, Scored>[];
  phase: 'guess' | 'reveal' | 'over';
}

export function newGeo(mode: string, players: Contestant[], count: number, world: WorldData, countries: CountriesData, rnd: (n: number) => number = fairIndex, places?: PlacesData): Geo {
  const n = Math.min(MAX_ROUNDS, Math.max(MIN_ROUNDS, Math.round(count)));
  const pool: Target[] =
    mode === 'world'
      ? world.c.filter((c) => c.ask).map((c) => ({ country: c.id, name: { en: c.en, de: c.de } }))
      : mode === 'capitals'
        ? world.c.filter((c) => c.ask && places?.capitals[c.id]).map((c) => ({ country: c.id, of: { en: c.en, de: c.de }, city: places!.capitals[c.id], name: { en: places!.capitals[c.id].en, de: places!.capitals[c.id].de } }))
        : mode === 'cities'
          ? (places?.cities ?? []).map((c) => ({ city: c, name: { en: c.en, de: c.de } }))
          : (countries.c[mode]?.cities ?? []).map((c) => ({ city: c, name: { en: c.en, de: c.de } }));
  const rounds: Target[] = [];
  while (rounds.length < n && pool.length) rounds.push(pool.splice(rnd(pool.length), 1)[0]);
  return { mode, rounds, at: 0, players: players.filter((p, i) => players.findIndex((x) => x.id === p.id) === i), guesses: {}, results: [], phase: 'guess' };
}

const valid = (p: Point) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;

/** A player's confirmed pin for this round (once; it can't be changed after). */
export function guess(g: Geo, id: string, p: Point): Geo {
  if (g.phase !== 'guess' || id in g.guesses || !g.players.some((x) => x.id === id) || !valid(p)) return g;
  return { ...g, guesses: { ...g.guesses, [id]: { lat: +p.lat.toFixed(4), lon: +p.lon.toFixed(4) } } };
}

/** Every player still here has pinned (`here`: who is still in the room; someone who left or went
 *  offline is not waited for). */
export function allGuessed(g: Geo, here: (id: string) => boolean = () => true) {
  const waiting = g.players.filter((p) => here(p.id));
  return waiting.length > 0 && waiting.every((p) => p.id in g.guesses);
}

/** How far a pin is from the round's place, and its points. */
export function score(g: Geo, target: Target, p: Point, world: WorldData, countries: CountriesData): Scored {
  let km: number;
  let scale = WORLD_SCALE_KM;
  if (target.city) {
    km = haversine(p, target.city);
    const map = countries.c[g.mode];
    if (map) scale = countryScale(map.box);
  } else {
    const c = world.c.find((x) => x.id === target.country);
    km = c ? distanceToShape(p, c.r, world.k) : Infinity;
  }
  return { ...p, km: Math.round(km * 10) / 10, pts: Number.isFinite(km) ? points(km, scale) : 0 };
}

/** The round ends: every pin is scored (a player with no pin gets nothing for it). */
export function reveal(g: Geo, world: WorldData, countries: CountriesData): Geo {
  if (g.phase !== 'guess') return g;
  const target = g.rounds[g.at];
  const res: Record<string, Scored> = {};
  for (const [id, p] of Object.entries(g.guesses)) res[id] = score(g, target, p, world, countries);
  return { ...g, results: [...g.results.slice(0, g.at), res], phase: 'reveal' };
}

export function next(g: Geo): Geo {
  if (g.phase !== 'reveal') return g;
  if (g.at + 1 >= g.rounds.length) return { ...g, phase: 'over' };
  return { ...g, at: g.at + 1, guesses: {}, phase: 'guess' };
}

/** Ended early: the rounds played so far count. */
export const end = (g: Geo): Geo => ({ ...g, phase: 'over', rounds: g.rounds.slice(0, g.results.length), at: Math.max(0, g.results.length - 1) });

export function addPlayers(g: Geo, ps: Contestant[]): Geo {
  const fresh = ps.filter((p) => !g.players.some((x) => x.id === p.id));
  return fresh.length ? { ...g, players: [...g.players, ...fresh] } : g;
}

export interface Standing extends Contestant {
  total: number;
  place: number;
  /** Average distance of their pins, km (null: no pins). */
  avgKm: number | null;
  /** Their closest pin: which round, how far. */
  best: { round: number; km: number } | null;
}

export function standings(g: Geo): Standing[] {
  const rows = g.players.map((p) => {
    const mine = g.results.map((r, i) => ({ round: i, s: r[p.id] })).filter((x) => x.s);
    const total = mine.reduce((a, x) => a + x.s.pts, 0);
    const avgKm = mine.length ? Math.round(mine.reduce((a, x) => a + x.s.km, 0) / mine.length) : null;
    const b = mine.reduce<{ round: number; km: number } | null>((acc, x) => (!acc || x.s.km < acc.km ? { round: x.round, km: x.s.km } : acc), null);
    return { ...p, total, avgKm, best: b };
  });
  rows.sort((a, b) => b.total - a.total);
  return rows.map((r) => ({ ...r, place: 1 + rows.filter((o) => o.total > r.total).length }));
}

/** A guest's change is taken only if it's their own pin for this round, nothing else. */
export function validGuestGuess(cur: Geo, next: Geo, from: string): boolean {
  const p = next.guesses?.[from];
  return !!p && JSON.stringify(next) === JSON.stringify(guess(cur, from, p)) && next !== cur && !(from in cur.guesses);
}

/**
 * Rooms: a guest's pin made while the host's state had already moved on (someone else pinned at the
 * same moment), put on the current state: same round, still guessing, not pinned yet. Null otherwise.
 */
export function rebaseGuess(cur: Geo, base: Geo, next: Geo, id: string): Geo | null {
  const p = next.guesses?.[id];
  if (!p || id in base.guesses || base.at !== cur.at || base.rounds[base.at]?.name.en !== cur.rounds[cur.at]?.name.en) return null;
  const g = guess(cur, id, p);
  return g === cur ? null : g;
}

export function cleanGeo(raw: unknown): Geo | null {
  const g = raw as Geo | null;
  if (!g || typeof g !== 'object' || typeof g.mode !== 'string' || !Array.isArray(g.rounds) || !Array.isArray(g.players) || !Array.isArray(g.results)) return null;
  if (!['guess', 'reveal', 'over'].includes(g.phase) || !g.guesses || typeof g.guesses !== 'object') return null;
  if (!g.rounds.length || !g.rounds.every((r) => r && r.name && typeof r.name.en === 'string')) return null;
  if (!g.players.every((p) => typeof p?.id === 'string' && typeof p.name === 'string') || !g.results.every((r) => r && typeof r === 'object')) return null;
  const at = Math.min(Math.max(0, g.rounds.length - 1), Math.max(0, Math.floor(Number(g.at) || 0)));
  return { ...g, at };
}

const UNKNOWN: Text = { en: '?', de: '?' };

/**
 * Rooms: the game as phone `id` gets it. While pins go in, the others' pins come only as "pinned"
 * (no place) and the city asked about without its coordinates; rounds still to come only as
 * placeholders. Everything shows at the reveal, as on the screen.
 */
export function geoFor(g: Geo, id: string): Geo {
  const guessing = g.phase === 'guess';
  return {
    ...g,
    rounds: g.rounds.map((r, i) =>
      i > g.at ? { name: UNKNOWN } : i === g.at && guessing && r.city ? { ...r, city: { ...r.city, lat: 0, lon: 0 } } : r,
    ),
    guesses: guessing ? Object.fromEntries(Object.entries(g.guesses).map(([k, p]) => [k, k === id ? p : { lat: 0, lon: 0 }])) : g.guesses,
  };
}
