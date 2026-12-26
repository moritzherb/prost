import { cloudFail, signedIn } from '../net/cloud';
import { lastAnswer } from '../net/last';
import { flushFinishes } from '../progress/sessions';

/*
 * Dice Coins (docs/PHASE5_ECONOMY.md): the wallet lives on the server (supabase/migrations/
 * 20261224000000_dice_coins.sql). The app reads the balance, the history and what a game pays; it
 * never sends an amount.
 */

export interface CoinEntry {
  id: number;
  /** What paid or took the coins: 'game', 'day' (first game of the day), later the shop and ads. */
  kind: string;
  amount: number;
  at: number;
  /** The game, for game coins. */
  game: string | null;
}
/** Coins a verified game pays; null where the amount is still open. */
export interface CoinRules {
  short: number | null;
  medium: number | null;
  long: number | null;
  session: number | null;
  firstOfDay: number | null;
}
export interface Coins {
  balance: number;
  history: CoinEntry[];
  rules: CoinRules;
}

/** One page of the history (the server's page size). */
export const COIN_PAGE = 30;

const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null);

function cleanEntry(raw: unknown): CoinEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = int(r.id);
  const amount = int(r.amount);
  const at = typeof r.at === 'string' ? Date.parse(r.at) : NaN;
  if (id === null || amount === null || typeof r.kind !== 'string' || Number.isNaN(at)) return null;
  return { id, kind: r.kind, amount, at, game: typeof r.game === 'string' ? r.game : null };
}

/** The server's answer, or null when it isn't one. */
export function cleanCoins(raw: unknown): Coins | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const balance = int(r.balance);
  if (balance === null || balance < 0 || !Array.isArray(r.history)) return null;
  const rules = (r.rules && typeof r.rules === 'object' ? r.rules : {}) as Record<string, unknown>;
  return {
    balance,
    history: r.history.map(cleanEntry).filter((e): e is CoinEntry => e !== null),
    rules: { short: int(rules.short), medium: int(rules.medium), long: int(rules.long), session: int(rules.session), firstOfDay: int(rules.first_of_day) },
  };
}

/** The wallet as last seen (its newest page). */
export const lastCoins = lastAnswer<Coins>();
/** The server said the balance beside something else (a purchase, a collected reward). */
export const balanceIs = (balance: number) => {
  const c = lastCoins.get();
  if (c) lastCoins.set({ ...c, balance });
};

/** The wallet, with the newest changes (older than `before` when given). */
export async function fetchCoins(before?: number): Promise<Coins> {
  const sb = await signedIn();
  // Games finished offline are reported first, so their coins are in the answer.
  await flushFinishes();
  const { data, error } = await sb.rpc('coins_mine', { p_before: before ?? null });
  if (error) cloudFail(error);
  const coins = cleanCoins(data);
  if (!coins) throw new Error('bad coins answer');
  return before === undefined ? lastCoins.set(coins) : coins;
}
