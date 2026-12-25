import { shuffle } from '../../lib/random';

/*
 * Low Tide: the rules (a game of the Golf family: swap high cards for low ones without seeing them all)
 * - Everyone's beach is twelve face-down cards, three rows of four. A card says how much water stands
 *   on it: 1 to 12, 0 is dry sand; a shell (−1) or a pearl (−2) takes water off.
 * - First everyone turns two of their own. The wettest two start.
 * - On your turn take the top card of the stock or of the pile. Swap it for any card of your beach (that
 *   one goes on the pile), or put a card from the stock straight on the pile and turn one of yours.
 * - Three the same in a column: the tide takes the whole column, onto the pile.
 * - Once somebody has no face-down card left, everyone else has one more turn. Then all is turned and
 *   counted. The one who closed has to be the driest alone, else their points count double (if above 0).
 * - They start the next round. Once somebody has 100 points, the fewest points win.
 */

export const ROWS = 3;
export const COLS = 4;
export const SPOTS = ROWS * COLS;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
/** The game ends with the round in which somebody gets here. */
export const END_AT = 100;
/** How many of their own cards everyone turns before the first turn. */
const PEEK = 2;

/** How many of each card: 140 in all, enough for eight beaches and a stock. */
const COUNT: [n: number, times: number][] = [[-2, 8], [-1, 10], [0, 14], ...Array.from({ length: 12 }, (_, i): [number, number] => [i + 1, 9])];
export const DECK: readonly number[] = COUNT.flatMap(([n, times]) => Array<number>(times).fill(n));

export interface Spot {
  n: number;
  up: boolean;
}
/** Row by row; null: washed away. */
export type Beach = (Spot | null)[];

export interface Game {
  beaches: Beach[];
  /** Top card first. */
  stock: number[];
  /** Top card last. */
  pile: number[];
  /** The card the player on turn has taken, for everyone to see. */
  hand: number | null;
  /** It came from the pile: it can't go back there. */
  taken: boolean;
  /** peek: everyone turns two. draw, place (a card in hand), turn (one put away, now turn one). */
  phase: 'peek' | 'draw' | 'place' | 'turn' | 'round-over' | 'game-over';
  turn: number;
  /** Who begins once everyone has turned two (null: the wettest two). */
  starter: number | null;
  /** Who had no face-down card left first in this round. */
  closer: number | null;
  /** Points of the rounds played. */
  totals: number[];
  /** The round just counted. */
  scored: { points: number[]; doubled: boolean } | null;
  round: number;
  /** The last move, so that every phone can show it. */
  did: Did | null;
  /** Counts the moves. */
  n: number;
}

interface Did {
  who: number;
  k: Move['k'];
  at?: number;
  /** Columns washed away, and what lay in them. */
  gone?: { who: number; col: number; n: number }[];
}

export type Move = { k: 'draw' } | { k: 'take' } | { k: 'toss' } | { k: 'swap'; at: number } | { k: 'turn'; at: number };

/** Nothing face down left. */
export const isDry = (b: Beach) => b.every((s) => !s || s.up);
/** The water on the cards everyone can see. */
export const points = (b: Beach) => b.reduce((sum, s) => sum + (s?.up ? s.n : 0), 0);
const turned = (b: Beach) => b.filter((s) => s?.up).length;

function deal(players: number, keep: Pick<Game, 'starter' | 'totals' | 'round' | 'n'>): Game {
  const cards = shuffle(DECK);
  const beaches = Array.from({ length: players }, () => cards.splice(0, SPOTS).map((n): Spot => ({ n, up: false })));
  const pile = cards.splice(0, 1);
  return { beaches, stock: cards, pile, hand: null, taken: false, phase: 'peek', turn: 0, closer: null, scored: null, did: null, ...keep };
}

export const newGame = (players: number) => deal(players, { starter: null, totals: Array<number>(players).fill(0), round: 1, n: 0 });

/** The next round: whoever closed the last one starts. */
export const nextRound = (g: Game): Game => (g.phase === 'round-over' ? deal(g.beaches.length, { starter: g.closer, totals: g.totals, round: g.round + 1, n: g.n + 1 }) : g);

/** The players with the fewest points (several: they share the win). */
export function winners(g: Game) {
  const low = Math.min(...g.totals);
  return g.totals.flatMap((x, i) => (x === low ? [i] : []));
}

/** Columns of three open cards that are the same go; what's left of the beach. */
function wash(b: Beach) {
  const gone = Array.from({ length: COLS }, (_, col) => ({ col, n: b[col]?.n ?? 0 })).filter(({ col, n }) => [col, col + COLS, col + 2 * COLS].every((i) => b[i]?.up && b[i].n === n));
  return { beach: b.map((s, i) => (gone.some((x) => x.col === i % COLS) ? null : s)), gone };
}

/** The player's beach after a move: columns washed away, then the next turn, or the round counted. */
function settle(g: Game, who: number, changed: Beach, did: Did): Game {
  const beaches = g.beaches.map((b, i) => (i === who ? changed : b));
  const pile = [...g.pile];
  const gone: NonNullable<Did['gone']> = [];
  const washAt = (i: number) => {
    const w = wash(beaches[i]);
    beaches[i] = w.beach;
    for (const x of w.gone) {
      gone.push({ who: i, ...x });
      pile.push(x.n, x.n, x.n);
    }
  };
  washAt(who);
  const closer = g.closer ?? (isDry(beaches[who]) ? who : null);
  const turn = (who + 1) % beaches.length;
  const next: Game = { ...g, beaches, pile, hand: null, taken: false, phase: 'draw', turn, closer, n: g.n + 1, did };
  if (turn === closer) {
    // Everyone else has had their last turn: all is turned, and columns that match now go too.
    beaches.forEach((b, i) => {
      beaches[i] = b.map((s) => s && { ...s, up: true });
      washAt(i);
    });
    const wet = beaches.map(points);
    const doubled = wet[closer] > 0 && wet.some((x, i) => i !== closer && x <= wet[closer]);
    next.scored = { points: wet.map((x, i) => (doubled && i === closer ? 2 * x : x)), doubled };
    next.totals = g.totals.map((x, i) => x + next.scored!.points[i]);
    next.phase = next.totals.some((x) => x >= END_AT) ? 'game-over' : 'round-over';
  }
  if (gone.length) next.did = { ...did, gone };
  return next;
}

const isSpot = (at: unknown): at is number => Number.isInteger(at) && (at as number) >= 0 && (at as number) < SPOTS;

/**
 * The move made by player `who`, or `g` itself when it isn't allowed. In a room it comes from another
 * phone, so everything about it is checked here.
 */
export function applyMove(g: Game, m: Move, who: number): Game {
  const mine = g.beaches[who];
  if (!mine) return g;
  const did = (at?: number): Did => ({ who, k: m.k, ...(at == null ? {} : { at }) });
  if (g.phase === 'peek') {
    if (m?.k !== 'turn' || !isSpot(m.at) || turned(mine) >= PEEK || mine[m.at]?.up !== false) return g;
    const beaches = g.beaches.map((b, i) => (i === who ? open(b, m.at) : b));
    const waiting = beaches.findIndex((b) => turned(b) < PEEK);
    const next = { ...g, beaches, n: g.n + 1, did: did(m.at) };
    if (waiting >= 0) return { ...next, turn: waiting };
    const wet = beaches.map(points);
    return { ...next, phase: 'draw', turn: g.starter ?? wet.indexOf(Math.max(...wet)) };
  }
  if (who !== g.turn) return g;
  if (g.phase === 'draw' && m?.k === 'draw') {
    // Empty: the pile without its top card is shuffled and lies there again.
    const [card, ...stock] = g.stock.length ? g.stock : shuffle(g.pile.slice(0, -1));
    if (card == null) return g;
    return { ...g, stock, pile: g.stock.length ? g.pile : g.pile.slice(-1), hand: card, taken: false, phase: 'place', n: g.n + 1, did: did() };
  }
  if (g.phase === 'draw' && m?.k === 'take') {
    const top = g.pile.at(-1);
    return top == null ? g : { ...g, pile: g.pile.slice(0, -1), hand: top, taken: true, phase: 'place', n: g.n + 1, did: did() };
  }
  if (g.phase === 'place' && g.hand != null && m?.k === 'toss' && !g.taken) {
    return { ...g, pile: [...g.pile, g.hand], hand: null, phase: 'turn', n: g.n + 1, did: did() };
  }
  if (g.phase === 'place' && g.hand != null && m?.k === 'swap' && isSpot(m.at) && mine[m.at]) {
    const card = { n: g.hand, up: true };
    return settle({ ...g, pile: [...g.pile, mine[m.at]!.n] }, who, mine.map((s, i) => (i === m.at ? card : s)), did(m.at));
  }
  if (g.phase === 'turn' && m?.k === 'turn' && isSpot(m.at) && mine[m.at]?.up === false) return settle(g, who, open(mine, m.at), did(m.at));
  return g;
}

const open = (b: Beach, at: number): Beach => b.map((s, i) => (s && i === at ? { ...s, up: true } : s));
