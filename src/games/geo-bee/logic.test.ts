import { describe, expect, it } from 'vitest';
import countriesJson from './data/countries.json';
import placesJson from './data/places.json';
import worldJson from './data/world.json';
import { allGuessed, cleanGeo, countryScale, distanceToShape, end, guess, haversine, inside, MAX_POINTS, newGeo, next, points, rebaseGuess, reveal, score, standings, validGuestGuess, WORLD_SCALE_KM, type CountriesData, type PlacesData, type WorldData } from './logic';

const world = worldJson as WorldData;
const countries = countriesJson as unknown as CountriesData;
const places = placesJson as unknown as PlacesData;
const players = [
  { id: 'a', name: 'Ann', color: '#f00' },
  { id: 'b', name: 'Ben', color: '#0f0' },
];
const shape = (id: string) => world.c.find((c) => c.id === id)!.r;

describe('distances', () => {
  it('haversine matches known distances', () => {
    const berlin = { lat: 52.52, lon: 13.405 };
    const paris = { lat: 48.8566, lon: 2.3522 };
    expect(haversine(berlin, paris)).toBeGreaterThan(870);
    expect(haversine(berlin, paris)).toBeLessThan(885);
    expect(haversine(berlin, berlin)).toBe(0);
    // Half the earth round, across the date line.
    expect(haversine({ lat: 0, lon: 179 }, { lat: 0, lon: -179 })).toBeLessThan(230);
  });

  it('a pin inside the country is 0 km off; outside, the distance to its border', () => {
    expect(inside({ lat: 51, lon: 10 }, shape('DE'), world.k)).toBe(true);
    expect(distanceToShape({ lat: 51, lon: 10 }, shape('DE'), world.k)).toBe(0);
    // Paris is roughly 300–500 km from the German border (coarse map).
    const d = distanceToShape({ lat: 48.86, lon: 2.35 }, shape('DE'), world.k);
    expect(d).toBeGreaterThan(250);
    expect(d).toBeLessThan(550);
    // Far away: still sensible (Sydney to Germany, well over 10 000 km).
    expect(distanceToShape({ lat: -33.87, lon: 151.21 }, shape('DE'), world.k)).toBeGreaterThan(14000);
  });
});

describe('points', () => {
  it('perfect is the maximum; it falls off smoothly and never goes below 0', () => {
    expect(points(0, WORLD_SCALE_KM)).toBe(MAX_POINTS);
    expect(points(WORLD_SCALE_KM, WORLD_SCALE_KM)).toBe(Math.round(MAX_POINTS / Math.E));
    expect(points(500, WORLD_SCALE_KM)).toBeGreaterThan(points(1000, WORLD_SCALE_KM));
    expect(points(20000, WORLD_SCALE_KM)).toBeGreaterThanOrEqual(0);
    expect(points(-5, WORLD_SCALE_KM)).toBe(MAX_POINTS);
  });

  it('scales country maps by their size', () => {
    expect(countryScale(countries.c.US.box)).toBeGreaterThan(countryScale(countries.c.CH.box));
    expect(countryScale([0, 0, 0.01, 0.01])).toBe(20);
  });
});

describe('data', () => {
  it('asks only countries it can draw, with German names; every country map has cities inside its view', () => {
    const asked = world.c.filter((c) => c.ask);
    expect(asked.length).toBeGreaterThan(100);
    for (const c of asked) {
      expect(c.r.length).toBeGreaterThan(0);
      expect(c.de.length).toBeGreaterThan(0);
    }
    for (const [id, m] of Object.entries(countries.c)) {
      expect(m.cities.length, id).toBeGreaterThanOrEqual(9);
      const [w, s, e, n] = m.box;
      for (const city of m.cities) expect(city.lon >= w && city.lon <= e && city.lat >= s && city.lat <= n, `${id} ${city.en}`).toBe(true);
    }
  });
});

describe('a game', () => {
  it('plays rounds: pins once, scored at the reveal, then the next round', () => {
    let g = newGeo('DE', players, 3, world, countries);
    expect(g.rounds).toHaveLength(3);
    expect(new Set(g.rounds.map((r) => r.city!.en)).size).toBe(3);
    const city = g.rounds[0].city!;
    g = guess(g, 'a', { lat: city.lat, lon: city.lon });
    // A second pin from the same player: ignored.
    expect(guess(g, 'a', { lat: 0, lon: 0 })).toBe(g);
    expect(allGuessed(g)).toBe(false);
    // b left the room or went offline: nobody waits for them.
    expect(allGuessed(g, (id) => id !== 'b')).toBe(true);
    expect(allGuessed(g, () => false)).toBe(false);
    g = guess(g, 'b', { lat: city.lat + 1, lon: city.lon });
    expect(allGuessed(g)).toBe(true);
    g = reveal(g, world, countries);
    expect(g.results[0].a.pts).toBe(MAX_POINTS);
    expect(g.results[0].b.km).toBeGreaterThan(100);
    expect(g.results[0].b.pts).toBeLessThan(MAX_POINTS);
    // Revealing twice changes nothing.
    expect(reveal(g, world, countries)).toBe(g);
    g = next(g);
    expect(g.at).toBe(1);
    expect(g.guesses).toEqual({});
  });

  it('ends after the last round with standings and stats', () => {
    let g = newGeo('world', players, 3, world, countries);
    for (let i = 0; i < 3; i++) {
      g = guess(g, 'a', { lat: 0, lon: 0 });
      g = reveal(g, world, countries);
      g = next(g);
    }
    expect(g.phase).toBe('over');
    const s = standings(g);
    expect(s[0].id).toBe('a');
    expect(s[0].avgKm).not.toBeNull();
    expect(s[0].best).not.toBeNull();
    // Ben never pinned: no points, no stats.
    expect(s[1]).toMatchObject({ id: 'b', total: 0, avgKm: null, best: null });
  });

  it('ending early keeps the rounds played', () => {
    let g = newGeo('world', players, 5, world, countries);
    g = next(reveal(guess(g, 'a', { lat: 10, lon: 10 }), world, countries));
    g = end(g);
    expect(g.phase).toBe('over');
    expect(g.rounds).toHaveLength(1);
  });

  it('a world pin inside the country scores the maximum', () => {
    const g = newGeo('world', players, 3, world, countries);
    const t = { country: 'DE', name: { en: 'Germany', de: 'Deutschland' } };
    expect(score(g, t, { lat: 51, lon: 10 }, world, countries).pts).toBe(MAX_POINTS);
  });

  it('takes only a guest’s own first pin', () => {
    const g = newGeo('world', players, 3, world, countries);
    const mine = guess(g, 'b', { lat: 1, lon: 2 });
    expect(validGuestGuess(g, mine, 'b')).toBe(true);
    expect(validGuestGuess(g, mine, 'a')).toBe(false);
    expect(validGuestGuess(mine, guess({ ...mine, guesses: {} }, 'b', { lat: 3, lon: 3 }), 'b')).toBe(false);
    expect(validGuestGuess(g, reveal(mine, world, countries), 'b')).toBe(false);
  });

  it('cleans stored games', () => {
    const g = newGeo('FR', players, 4, world, countries);
    expect(cleanGeo(JSON.parse(JSON.stringify(g)))).toEqual(g);
    expect(cleanGeo({ mode: 1 })).toBeNull();
    for (const bad of [{ players: [null] }, { rounds: [] }, { results: [null] }]) expect(cleanGeo({ ...g, ...bad })).toBeNull();
  });
});

describe('capitals and big cities', () => {
  it('capitals: one round per country, the pin is scored against the capital, on the world scale', () => {
    const g = newGeo('capitals', players, 5, world, countries, undefined, places);
    expect(g.rounds).toHaveLength(5);
    for (const r of g.rounds) {
      expect(r.of?.en).toBeTruthy();
      expect(r.city).toEqual(places.capitals[r.country!]);
      expect(r.name.en).toBe(r.city!.en);
    }
    const t = g.rounds[0];
    expect(score(g, t, t.city!, world, countries).pts).toBe(MAX_POINTS);
    expect(score(g, t, { lat: t.city!.lat + 18, lon: t.city!.lon }, world, countries).km).toBeGreaterThan(1900);
  });

  it('big cities: the biggest in the world, every one with a German name', () => {
    const g = newGeo('cities', players, 5, world, countries, undefined, places);
    expect(g.rounds).toHaveLength(5);
    expect(places.cities.length).toBeGreaterThan(30);
    for (const r of g.rounds) expect(r.city).toBeTruthy();
  });

  it('knows where Burundi moved its capital in 2019', () => {
    expect(places.capitals.BI).toMatchObject({ en: 'Gitega', de: 'Gitega' });
  });

  it('writes its places the way each language does', () => {
    const all = [...Object.values(places.capitals), ...places.cities, ...Object.values(countries.c).flatMap((m) => m.cities)];
    for (const { en, de } of all) for (const s of [en, de]) expect(s).toBe(s.trim().replace(/\s+/g, ' '));
    expect(places.capitals.DK).toMatchObject({ en: 'Copenhagen', de: 'Kopenhagen' });
    expect(all.find((c) => c.en === 'Ho Chi Minh City')?.de).toBe('Ho-Chi-Minh-Stadt');
  });

  it('knows a capital for every country it asks about', () => {
    for (const c of world.c.filter((x) => x.ask)) expect(places.capitals[c.id], c.en).toBeTruthy();
  });
});

describe('two pins at the same moment (rooms)', () => {
  it('a pin made on an older state lands on the current one, not lost', () => {
    const base = newGeo('world', players, 3, world, countries);
    const p = { lat: 10, lon: 20 };
    const cur = guess(base, players[0].id, { lat: 1, lon: 2 }); // the other pin got to the host first
    const late = guess(base, players[1].id, p); // what the second phone sent, made from base
    const g = rebaseGuess(cur, base, late, players[1].id)!;
    expect(Object.keys(g.guesses).sort()).toEqual([players[0].id, players[1].id].sort());
    expect(validGuestGuess(cur, g, players[1].id)).toBe(true);
  });
  it('not into another round, nor a second pin', () => {
    const base = newGeo('world', players, 3, world, countries);
    const late = guess(base, players[1].id, { lat: 10, lon: 20 });
    expect(rebaseGuess({ ...base, at: 1 }, base, late, players[1].id)).toBeNull();
    expect(rebaseGuess(guess(base, players[1].id, { lat: 5, lon: 5 }), base, late, players[1].id)).toBeNull();
  });
});
