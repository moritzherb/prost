// Builds src/games/geo-bee/data/places.json (the capitals of the countries the world map asks about,
// and the biggest cities) from Natural Earth, which is in the public domain. Run after geo-data.mjs
// with the same folder; it also needs ne_110m_populated_places.geojson (German names).
//
//   curl -LO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_populated_places.geojson
//   node tools/geo-places.mjs ne
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node tools/geo-places.mjs <folder with the Natural Earth geojson files>');
const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const out = new URL('../src/games/geo-bee/data/', import.meta.url);
const world = JSON.parse(readFileSync(new URL('world.json', out), 'utf8'));
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const german = read('ne_110m_populated_places.geojson').features.map((f) => f.properties);
const deOf = (name, ascii, cc) => {
  const hit = german.find((p) => p.ISO_A2 === cc && [p.NAME, p.NAMEASCII].some((n) => n && fold(n) === fold(ascii || name)));
  return hit?.NAME_DE || name;
};
const places = read('ne_10m_populated_places_simple.geojson').features.map((f) => f.properties);
// The country's own capital ("Admin-0 capital"), not an alternate seat of government or a regional one.
const caps = places.filter((p) => p.adm0cap === 1).sort((a, b) => (b.featurecla === 'Admin-0 capital') - (a.featurecla === 'Admin-0 capital'));
// Names Natural Earth has in another language than the one asked for.
const NAMES = { København: { en: 'Copenhagen' }, 'Ho Chi Minh City': { de: 'Ho-Chi-Minh-Stadt' } };
const tidy = (s) => s.replace(/\s+/g, ' ');
const pt = (p, cc) => ({ en: tidy(p.name), de: tidy(deOf(p.name, p.nameascii, cc)), lat: +p.latitude.toFixed(3), lon: +p.longitude.toFixed(3), ...NAMES[p.name] });

// Where Natural Earth lists several seats of government, none or an old one, the one meant today.
const OVERRIDE = { BI: 'Gitega', TZ: 'Dodoma', ZA: 'Pretoria', BJ: 'Porto-Novo', SS: 'Juba' };
const capitals = {};
for (const c of world.c.filter((x) => x.ask)) {
  const hit = (OVERRIDE[c.id] && places.find((p) => p.iso_a2 === c.id && p.name === OVERRIDE[c.id])) || caps.find((p) => p.iso_a2 === c.id) || caps.find((p) => p.adm0_a3 === c.id);
  if (!hit) {
    console.warn('no capital for', c.id, c.en);
    continue;
  }
  capitals[c.id] = pt(hit, hit.iso_a2);
}
// The biggest cities, one per country at most three, so the round isn't all one place.
const seen = {};
const cities = places
  .filter((p) => p.pop_max > 4_000_000)
  .sort((a, b) => b.pop_max - a.pop_max)
  .filter((p) => (seen[p.iso_a2] = (seen[p.iso_a2] ?? 0) + 1) <= 3)
  .slice(0, 60)
  .map((p) => ({ ...pt(p, p.iso_a2), cc: p.iso_a2 }));
writeFileSync(new URL('places.json', out), JSON.stringify({ capitals, cities }));
console.log('capitals', Object.keys(capitals).length, 'cities', cities.length);
