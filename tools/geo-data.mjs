// Builds the Geography Bee maps (src/games/geo-bee/data/*.json) from Natural Earth, which is in the
// public domain (https://www.naturalearthdata.com/about/terms-of-use/). Run it again only to change
// the data; the app never downloads anything.
//
//   mkdir ne && cd ne
//   for f in ne_110m_admin_0_countries ne_50m_admin_0_countries ne_10m_populated_places_simple; do
//     curl -LO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/$f.geojson
//   done
//   node tools/geo-data.mjs ne
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node tools/geo-data.mjs <folder with the Natural Earth geojson files>');
const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const out = new URL('../src/games/geo-bee/data/', import.meta.url);
mkdirSync(out, { recursive: true });

const polygons = (g) => (g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : []);
const iso = (p) => (p.ISO_A2_EH && p.ISO_A2_EH !== '-99' ? p.ISO_A2_EH : p.ISO_A2);

/** A ring as whole numbers (degrees × k), repeated points dropped. */
function pack(ring, k) {
  const flat = [];
  for (const [lon, lat] of ring) {
    const x = Math.round(lon * k);
    const y = Math.round(lat * k);
    if (flat.length && flat[flat.length - 2] === x && flat[flat.length - 1] === y) continue;
    flat.push(x, y);
  }
  return flat.length >= 8 ? flat : null;
}

/* ---------- World: every country to draw; the ones to ask about marked ---------- */
// Asked: countries (not dependencies) with at least 2.5 million people, so the round is fair.
const MIN_POP = 2_500_000;
const world = read('ne_110m_admin_0_countries.geojson').features
  .filter((f) => f.properties.NAME !== 'Antarctica')
  .map((f) => {
    const p = f.properties;
    // Outer rings only: holes (lakes, enclaves) don't matter at this scale.
    const r = polygons(f.geometry).map((poly) => pack(poly[0], 10)).filter(Boolean);
    const ask = /country/i.test(p.TYPE) && p.POP_EST >= MIN_POP && iso(p) !== '-99';
    return { id: iso(p) === '-99' ? p.ADM0_A3 : iso(p), en: p.NAME_EN || p.NAME, de: p.NAME_DE || p.NAME_EN || p.NAME, ask, r };
  });
writeFileSync(new URL('world.json', out), JSON.stringify({ k: 10, c: world }));

/* ---------- Country maps: the country's shape and its best-known cities ---------- */
// The part of the country the map shows (overseas parts and far islands left out).
const VIEWS = {
  DE: [5.8, 47.2, 15.1, 55.1],
  AT: [9.5, 46.3, 17.2, 49.1],
  CH: [5.9, 45.8, 10.5, 47.9],
  FR: [-5.2, 41.3, 9.6, 51.2],
  IT: [6.6, 36.6, 18.6, 47.1],
  ES: [-9.4, 35.9, 4.4, 43.9],
  GB: [-8.2, 49.9, 1.8, 60.9],
  US: [-124.8, 24.5, -66.9, 49.4],
  AU: [113, -43.7, 153.7, -10.6],
  JP: [129.3, 30.9, 145.9, 45.6],
};
// [English, German, name in Natural Earth if it differs from the English one].
const CITIES = {
  DE: [['Berlin', 'Berlin'], ['Hamburg', 'Hamburg'], ['Munich', 'München'], ['Cologne', 'Köln'], ['Frankfurt', 'Frankfurt am Main'], ['Stuttgart', 'Stuttgart'], ['Düsseldorf', 'Düsseldorf'], ['Leipzig', 'Leipzig'], ['Dresden', 'Dresden'], ['Hanover', 'Hannover'], ['Nuremberg', 'Nürnberg'], ['Bremen', 'Bremen'], ['Rostock', 'Rostock'], ['Freiburg', 'Freiburg im Breisgau'], ['Kiel', 'Kiel']],
  AT: [['Vienna', 'Wien'], ['Graz', 'Graz'], ['Linz', 'Linz'], ['Salzburg', 'Salzburg'], ['Innsbruck', 'Innsbruck'], ['Klagenfurt', 'Klagenfurt'], ['Bregenz', 'Bregenz'], ['Eisenstadt', 'Eisenstadt'], ['Wiener Neustadt', 'Wiener Neustadt']],
  CH: [['Zurich', 'Zürich'], ['Geneva', 'Genf'], ['Basel', 'Basel'], ['Bern', 'Bern'], ['Lausanne', 'Lausanne'], ['Lucerne', 'Luzern', 'Luzern'], ['St. Gallen', 'St. Gallen', 'Saint Gallen'], ['Lugano', 'Lugano'], ['Chur', 'Chur'], ['Sion', 'Sitten']],
  FR: [['Paris', 'Paris'], ['Marseille', 'Marseille'], ['Lyon', 'Lyon'], ['Toulouse', 'Toulouse'], ['Nice', 'Nizza'], ['Nantes', 'Nantes'], ['Strasbourg', 'Straßburg'], ['Bordeaux', 'Bordeaux'], ['Lille', 'Lille'], ['Rennes', 'Rennes'], ['Montpellier', 'Montpellier'], ['Brest', 'Brest']],
  IT: [['Rome', 'Rom'], ['Milan', 'Mailand'], ['Naples', 'Neapel'], ['Turin', 'Turin'], ['Florence', 'Florenz'], ['Venice', 'Venedig'], ['Bologna', 'Bologna'], ['Genoa', 'Genua'], ['Palermo', 'Palermo'], ['Bari', 'Bari'], ['Verona', 'Verona'], ['Trieste', 'Triest']],
  ES: [['Madrid', 'Madrid'], ['Barcelona', 'Barcelona'], ['Valencia', 'Valencia'], ['Seville', 'Sevilla'], ['Bilbao', 'Bilbao'], ['Málaga', 'Málaga', 'Malaga'], ['Zaragoza', 'Saragossa'], ['Granada', 'Granada'], ['Santiago de Compostela', 'Santiago de Compostela'], ['A Coruña', 'A Coruña', 'La Coruña'], ['Alicante', 'Alicante'], ['Salamanca', 'Salamanca']],
  GB: [['London', 'London'], ['Manchester', 'Manchester'], ['Birmingham', 'Birmingham'], ['Glasgow', 'Glasgow'], ['Edinburgh', 'Edinburgh'], ['Liverpool', 'Liverpool'], ['Cardiff', 'Cardiff'], ['Belfast', 'Belfast'], ['Newcastle', 'Newcastle', 'Newcastle'], ['Bristol', 'Bristol'], ['Aberdeen', 'Aberdeen'], ['Plymouth', 'Plymouth']],
  US: [['New York', 'New York'], ['Los Angeles', 'Los Angeles'], ['Chicago', 'Chicago'], ['Houston', 'Houston'], ['Miami', 'Miami'], ['Seattle', 'Seattle'], ['Denver', 'Denver'], ['Boston', 'Boston'], ['San Francisco', 'San Francisco'], ['Atlanta', 'Atlanta'], ['Las Vegas', 'Las Vegas'], ['New Orleans', 'New Orleans'], ['Washington, D.C.', 'Washington, D.C.', 'Washington, D.C.'], ['Phoenix', 'Phoenix']],
  AU: [['Sydney', 'Sydney'], ['Melbourne', 'Melbourne'], ['Brisbane', 'Brisbane'], ['Perth', 'Perth'], ['Adelaide', 'Adelaide'], ['Darwin', 'Darwin'], ['Hobart', 'Hobart'], ['Canberra', 'Canberra'], ['Cairns', 'Cairns'], ['Alice Springs', 'Alice Springs']],
  JP: [['Tokyo', 'Tokio'], ['Osaka', 'Osaka'], ['Kyoto', 'Kyoto'], ['Sapporo', 'Sapporo'], ['Fukuoka', 'Fukuoka'], ['Hiroshima', 'Hiroshima'], ['Nagoya', 'Nagoya'], ['Sendai', 'Sendai'], ['Nagasaki', 'Nagasaki'], ['Kagoshima', 'Kagoshima']],
};

const fine = read('ne_50m_admin_0_countries.geojson').features;
const places = read('ne_10m_populated_places_simple.geojson').features.map((f) => f.properties);
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const inBox = (ring, [w, s, e, n]) => ring.some(([x, y]) => x >= w && x <= e && y >= s && y <= n);

const countries = {};
for (const [id, box] of Object.entries(VIEWS)) {
  const f = fine.find((x) => iso(x.properties) === id);
  if (!f) throw new Error(`no shape for ${id}`);
  const r = polygons(f.geometry).filter((poly) => inBox(poly[0], box)).map((poly) => pack(poly[0], 100)).filter(Boolean);
  const cities = CITIES[id].map(([en, de, ne]) => {
    const want = fold(ne ?? en);
    const hits = places.filter((p) => p.iso_a2 === id && [p.name, p.nameascii, ...(p.namealt ?? '').split('|')].some((n) => n && fold(n) === want));
    if (!hits.length) throw new Error(`no city ${en} in ${id}`);
    const p = hits.sort((a, b) => b.pop_max - a.pop_max)[0];
    return { en, de, lat: +p.latitude.toFixed(3), lon: +p.longitude.toFixed(3) };
  });
  countries[id] = { en: f.properties.NAME_EN || f.properties.NAME, de: f.properties.NAME_DE, box, r, cities };
}
writeFileSync(new URL('countries.json', out), JSON.stringify({ k: 100, c: countries }));
console.log('world', world.length, 'asked', world.filter((c) => c.ask).length, 'countries', Object.keys(countries).length);
