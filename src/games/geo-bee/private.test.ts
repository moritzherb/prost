import { describe, expect, it } from 'vitest';
import { restoreHidden } from '../../net/shared';
import countriesJson from './data/countries.json';
import placesJson from './data/places.json';
import worldJson from './data/world.json';
import { cleanGeo, geoFor, guess, newGeo, next, reveal, validGuestGuess, type CountriesData, type PlacesData, type WorldData } from './logic';

const world = worldJson as WorldData;
const countries = countriesJson as unknown as CountriesData;
const places = placesJson as unknown as PlacesData;
const players = ['a', 'b', 'c'].map((id) => ({ id, name: id, color: '#000' }));
const cities = () => newGeo('cities', players, 5, world, countries, undefined, places);

describe('Geo Bee: no pin and no place before the reveal', () => {
  it('while pinning: own pin only, the others only as pinned; the city without its place; later rounds unknown', () => {
    const g = guess(guess(cities(), 'a', { lat: 48.1, lon: 11.5 }), 'b', { lat: 40.4, lon: -3.7 });
    const v = geoFor(g, 'b');
    expect(Object.keys(v.guesses)).toEqual(['a', 'b']);
    expect(v.guesses.b).toEqual(g.guesses.b);
    expect(v.guesses.a).toEqual({ lat: 0, lon: 0 });
    expect(v.rounds[0].name).toEqual(g.rounds[0].name);
    expect(v.rounds[0].city).toMatchObject({ lat: 0, lon: 0 });
    const sent = JSON.stringify(v);
    for (const r of g.rounds) expect(sent).not.toContain(String(r.city!.lat));
    for (const r of g.rounds.slice(1)) expect(sent).not.toContain(JSON.stringify(r.name.en));
    expect(cleanGeo(v)).not.toBeNull();
  });

  it('at the reveal, the round shows whole', () => {
    const g = reveal(guess(guess(guess(cities(), 'a', { lat: 1, lon: 1 }), 'b', { lat: 2, lon: 2 }), 'c', { lat: 3, lon: 3 }), world, countries);
    const v = geoFor(g, 'b');
    expect(v.guesses).toEqual(g.guesses);
    expect(v.results).toEqual(g.results);
    expect(v.rounds[0]).toEqual(g.rounds[0]);
    // The next round: its place hidden again.
    expect(geoFor(next(g), 'b').rounds[1].city).toMatchObject({ lat: 0, lon: 0 });
  });

  it('a pin made on what the phone was sent is taken on the host, the others’ pins kept', () => {
    const real = guess(cities(), 'a', { lat: 48.1, lon: 11.5 });
    const sent = geoFor(real, 'b');
    const mine = guess(sent, 'b', { lat: 52.5, lon: 13.4 });
    const nx = restoreHidden(real, sent, mine) as typeof real;
    expect(validGuestGuess(real, nx, 'b')).toBe(true);
    expect(nx).toEqual(guess(real, 'b', { lat: 52.5, lon: 13.4 }));
  });
});
