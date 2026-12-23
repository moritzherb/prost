import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const geoBee: GameDefinition = {
  id: 'geo-bee',
  table: 'clean',
  name: tx('Geography Bee'),
  emoji: '🌍',
  tagline: tx('Pin it on the map. Closest wins.'),
  color: 'var(--c-blue)',
  categories: ['party', 'quick'],
  minPlayers: 2,
  minutes: [10, 25],
  rules: [
    tx('Pick what to find: countries, capitals, big cities, or the cities of one country.'),
    tx('Each round names a place. Everyone puts a pin where they think it is, without seeing the others.'),
    tx('Drag to move the map, pinch or use + and − to zoom, tap to put or move your pin, then lock it in.'),
    tx('The closer, the more points: up to 5000 a round. On the world map, a pin inside the country is spot on.'),
    tx('After the last round, the most points win.'),
  ],
  component: lazyGame(() => import('./GeoBee')),
  online: lazyGame(() => import('./GeoBee').then((m) => ({ default: m.GeoBeeOnline }))),
  phones: tx('Also on every phone'),
};

export default geoBee;
