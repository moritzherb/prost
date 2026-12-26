import { load, save } from '../lib/storage';
import type { Platform } from '../lib/platform';

/** Where the games and the widgets sit on the home screen, as the user arranged them (one order per phone look). */
const key = (os: Platform) => `home-order-${os}`;

/** The stored order, kept to the games and widgets there are (new games go at the end, widgets that
 *  aren't in it to the front: they stood over the games before they had a place in it); none stored: null. */
export function loadOrder(os: Platform, games: string[], widgets: string[] = []): string[] | null {
  const raw = load<unknown>(key(os), null);
  if (!Array.isArray(raw)) return null;
  const order = arrange(raw, [...widgets, ...games]);
  const stored = new Set(raw);
  return [...widgets.filter((w) => !stored.has(w)), ...order.filter((id) => stored.has(id) || !isWidget(id))];
}

export function saveOrder(os: Platform, ids: string[]) {
  save(key(os), ids);
}

/** `ids` cleaned: only games there are, each once, and the ones missing appended in their order. */
export function arrange(ids: unknown[], games: string[]): string[] {
  const known = new Set(games);
  const kept = [...new Set(ids.filter((x): x is string => typeof x === 'string' && known.has(x)))];
  return [...kept, ...games.filter((g) => !kept.includes(g))];
}

/** The list with the item at `from` taken out and put in at `to` (the others move up or down). */
export function moveTo<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** The games taken off the home screen (the "−" while the apps wiggle): still in the library, search and drawer. */
const hiddenKey = (os: Platform) => `home-hidden-${os}`;

export function loadHidden(os: Platform): string[] {
  const raw = load<unknown>(hiddenKey(os), []);
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
}

export function saveHidden(os: Platform, ids: string[]) {
  save(hiddenKey(os), ids);
}

/** A widget on the home screen (home/Widgets.tsx). Its id says what it is: `w:crew`, `w:last`,
 *  `w:story`, or an album: `w:album-1`, `w:album-2` and so on. */
export interface Widget {
  id: string;
  /** An album: its name and its games. */
  name?: string;
  apps?: string[];
}
export type WidgetKind = 'crew' | 'last' | 'story' | 'album';

export const isWidget = (id: string) => id.startsWith('w:');
export const kindOf = (id: string) => id.slice(2).split('-')[0] as WidgetKind;

/** How many games an album holds, and the longest name it can have. */
export const ALBUM_MAX = 4;
export const ALBUM_NAME = 20;

const widgetsKey = (os: Platform) => `home-widgets-${os}`;

/** The widgets on the home screen; until the user changed them, the crew and the game played last. */
export function loadWidgets(os: Platform, games: string[]): Widget[] {
  const raw = load<unknown>(widgetsKey(os), null);
  if (!Array.isArray(raw)) return [{ id: 'w:crew' }, { id: 'w:last' }];
  const known = new Set(games);
  const seen = new Set<string>();
  const out: Widget[] = [];
  for (const w of raw as Partial<Widget>[]) {
    const id = w?.id;
    if (typeof id !== 'string' || !/^w:(crew|last|story|album-\d{1,6})$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    if (kindOf(id) !== 'album') out.push({ id });
    else
      out.push({
        id,
        name: typeof w.name === 'string' ? w.name.slice(0, ALBUM_NAME) : '',
        apps: Array.isArray(w.apps) ? [...new Set(w.apps)].filter((x) => known.has(x)).slice(0, ALBUM_MAX) : [],
      });
  }
  return out;
}

export function saveWidgets(os: Platform, widgets: Widget[]) {
  save(widgetsKey(os), widgets);
}

/** Another album, still empty. */
export const newAlbum = (widgets: Widget[]): Widget => ({
  id: `w:album-${1 + Math.max(0, ...widgets.filter((w) => kindOf(w.id) === 'album').map((w) => Number(w.id.split('-')[1])))}`,
  name: '',
  apps: [],
});

/** A place on the pages: an app's cell, or the first of the two by two a widget has. */
export interface Spot {
  page: number;
  row: number;
  col: number;
}

/** Pages of `rows` rows of four, filled one thing after the other: an app goes in the first cell that
 *  is free, a widget in the first two by two that is (the left or the right half). So a page is full
 *  before the next one starts, and the apps flow around the widgets. */
function packer(rows: number) {
  // Two rows for a widget and one for apps, also where there is hardly room for them.
  const n = Math.max(3, rows);
  const taken: boolean[][] = [];
  const cells = (row: number, col: number, widget: boolean) => (widget ? [0, 1, 4, 5] : [0]).map((c) => row * 4 + col + c);
  const free = (widget: boolean): Spot => {
    for (let page = 0; ; page++)
      for (let row = 0; row < (widget ? n - 1 : n); row++)
        for (let col = 0; col < 4; col += widget ? 2 : 1) if (cells(row, col, widget).every((c) => !taken[page]?.[c])) return { page, row, col };
  };
  const put = (id: string): Spot => {
    const at = free(isWidget(id));
    for (const c of cells(at.row, at.col, isWidget(id))) (taken[at.page] ??= [])[c] = true;
    return at;
  };
  return { free, put };
}

/** The pages with everything in its place (one page at least). */
export function pack(ids: string[], rows: number): (Spot & { id: string })[][] {
  const { put } = packer(rows);
  const pages: (Spot & { id: string })[][] = [[]];
  for (const id of ids) {
    const at = put(id);
    (pages[at.page] ??= []).push({ id, ...at });
  }
  return pages;
}

/**
 * The order with `id` let go on `page`, its middle at `x`, `y` (counted in cells from the middle of the
 * first one). Of all the places it could have between the others, the nearest one there. It depends only
 * on where it is, not on where the others have moved to meanwhile: so they never go to and fro.
 */
export function landAt(ids: string[], id: string, rows: number, page: number, x: number, y: number): string[] {
  const from = ids.indexOf(id);
  const rest = ids.filter((i) => i !== id);
  const widget = isWidget(id);
  const { free, put } = packer(rows);
  const spots: (Spot & { k: number })[] = [];
  for (let k = 0; k <= rest.length; k++) {
    spots.push({ ...free(widget), k });
    if (k < rest.length) put(rest[k]);
  }
  const here = spots.filter((s) => s.page === page);
  const end = here.at(-1);
  // A page that has run empty without it: the end.
  if (!end) return [...rest, id];
  const into = (k: number) => [...rest.slice(0, k), id, ...rest.slice(k)];
  const below = y - end.row;
  if (!widget && (below > 0.6 || (x > end.col && below > -0.6))) return into(end.k);
  // (The middle of a widget is between its four cells.)
  const mid = widget ? 0.5 : 0;
  const far = (s: Spot) => Math.hypot(s.col + mid - x, s.row + mid - y);
  return into(here.reduce((a, b) => (far(b) < far(a) || (b.k === from && far(b) === far(a)) ? b : a)).k);
}

/** Settings: the home screens as they first were (every game back, the first order, the first two widgets). */
export function resetHome() {
  for (const os of ['ios', 'android'] as Platform[]) {
    save(key(os), null);
    save(hiddenKey(os), []);
    save(widgetsKey(os), null);
  }
}
