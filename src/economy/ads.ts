import { native, onNative, toNative } from '../lib/native';
import { CloudError, cloudFail, cloudUserId, signedIn } from '../net/cloud';

/*
 * The post-game rewarded ad and the Wheel of Luck (docs/PHASE5_ECONOMY.md, "Corrections",
 * supabase/migrations/20261228000000_economy_corrections.sql). A finished game has paid its coins
 * already. If the player chooses the ad, the server opens a ticket for that game and rolls the
 * wheel right then; the page turns the wheel to that result, the store app shows the ad with the
 * ticket, and AdMob's signed callback to the server pays the game's coins x (multiplier - 1) on
 * top. This side never picks a result and never pays anything. The wheel holds x2, x3 and x5
 * only (supabase/migrations/20270101000000_owner_decisions.sql); a ticket or odd below x2 is refused.
 *
 * The standalone "watch an ad for coins" offer in the shop is a separate system with its own
 * tickets (ad_coins_*): at most the server's daily number of paid ads per account and UTC day.
 */

export interface WheelOdd {
  multiplier: number;
  weight: number;
}
/** One game's ad ticket, as the server has it. */
export interface AdTicket {
  ticket: string;
  base: number;
  multiplier: number;
  /** What a confirmed ad adds to the game's coins: base x (multiplier - 1). */
  bonus: number;
  confirmed: boolean;
  /** 'expired': AdMob confirmed too late, nothing was added. */
  refused: string | null;
  balance: number;
}
/** What a finished game paid, and whether its ad can be offered. */
export interface GameReward {
  coins: number;
  /** The first-game-of-the-day bonus paid with it. */
  day: number | null;
  ads: boolean;
  odds: WheelOdd[];
  ticket: AdTicket | null;
}

const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null);
const UUID = /^[0-9a-f-]{36}$/i;

export function cleanTicket(raw: unknown): AdTicket | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const base = int(r.base);
  const multiplier = int(r.multiplier);
  const bonus = int(r.bonus);
  if (typeof r.ticket !== 'string' || !UUID.test(r.ticket) || base === null || base <= 0 || multiplier === null || multiplier < 2 || bonus === null) return null;
  return { ticket: r.ticket, base, multiplier, bonus, confirmed: r.confirmed === true, refused: typeof r.refused === 'string' ? r.refused : null, balance: int(r.balance) ?? 0 };
}

export function cleanReward(raw: unknown): GameReward | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const coins = int(r.coins);
  if (coins === null || coins <= 0) return null;
  const day = int(r.day);
  return {
    coins,
    day: day !== null && day > 0 ? day : null,
    ads: r.ads === true,
    odds: (Array.isArray(r.odds) ? r.odds : []).flatMap((o) => {
      const x = (o ?? {}) as Record<string, unknown>;
      const multiplier = int(x.multiplier);
      const weight = int(x.weight);
      return multiplier !== null && weight !== null && multiplier >= 2 && weight > 0 ? [{ multiplier, weight }] : [];
    }),
    ticket: cleanTicket(r.ticket),
  };
}

/** Whether this phone can show a rewarded ad at all (the store app, a version that has them). */
export const adsHere = () => native?.rewarded === true;

/** What this finished game paid; null when it paid nothing (or the server doesn't know it). */
export async function fetchGameReward(session: string): Promise<GameReward | null> {
  const { data, error } = await (await signedIn()).rpc('game_reward', { p_session: session });
  if (error) cloudFail(error);
  return cleanReward(data);
}

/** Opens this game's ad: the server rolls the wheel now, once. Asking again gives the same ticket. */
export async function openTicket(session: string): Promise<AdTicket> {
  const { data, error } = await (await signedIn()).rpc('ad_ticket', { p_session: session });
  if (error) {
    // The post-game ad is off, or the game paid no coins.
    if (error.code === '55000' || error.code === 'P0002') throw new CloudError('limit');
    cloudFail(error);
  }
  const t = cleanTicket(data);
  if (!t) throw new CloudError('failed');
  return t;
}

/** Shows the ad in the store app for this ticket; how it ended. Nothing is paid by this. */
export async function playAd(ticket: string): Promise<'earned' | 'closed' | 'unavailable'> {
  const user = await cloudUserId();
  if (!user) throw new CloudError('failed');
  const ended = new Promise<'earned' | 'closed' | 'unavailable'>((resolve) => {
    const stop = onNative((msg) => {
      if (msg.type !== 'rewarded' || msg.ticket !== ticket) return;
      stop();
      resolve(msg.result);
    });
  });
  toNative({ type: 'rewarded', ticket, userId: user });
  return ended;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Asks `rpc` every 1.5 s, for up to `patienceMs`, until AdMob's confirmation reached the server. */
async function poll<T extends { confirmed: boolean }>(rpc: string, ticket: string, clean: (raw: unknown) => T | null, patienceMs: number): Promise<T | 'timeout'> {
  const client = await signedIn();
  const until = Date.now() + patienceMs;
  for (;;) {
    const { data, error } = await client.rpc(rpc, { p_ticket: ticket });
    const t = error ? null : clean(data);
    if (t?.confirmed) return t;
    if (Date.now() > until) return 'timeout';
    await wait(1500);
  }
}

/** Waits for AdMob's confirmation of a post-game ad. */
export const confirmation = (ticket: string, patienceMs = 30_000) => poll('ad_status', ticket, cleanTicket, patienceMs);

/** The standalone offer today: on or off, the amount, paid ads left and when they come back (UTC midnight). */
export interface CoinOffer {
  enabled: boolean;
  /** Only verified accounts (Apple, Google or a confirmed email) may watch; guests see why not. */
  verified: boolean;
  coins: number | null;
  limit: number;
  left: number;
  resetsAt: string;
}
/** One standalone ad's ticket. refused: 'limit' (the day's ads were used up first), 'expired' or 'unverified'. */
export interface CoinTicket {
  ticket: string;
  coins: number;
  confirmed: boolean;
  refused: string | null;
  balance: number;
}

export function cleanCoinOffer(raw: unknown): CoinOffer | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const limit = int(r.limit);
  const left = int(r.left);
  const coins = int(r.coins);
  if (limit === null || left === null || typeof r.resets_at !== 'string' || Number.isNaN(Date.parse(r.resets_at))) return null;
  return { enabled: r.enabled === true && coins !== null && coins > 0, verified: r.verified === true, coins: coins !== null && coins > 0 ? coins : null, limit, left: Math.max(0, Math.min(left, limit)), resetsAt: r.resets_at };
}

export function cleanCoinTicket(raw: unknown): CoinTicket | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const coins = int(r.coins);
  if (typeof r.ticket !== 'string' || !UUID.test(r.ticket) || coins === null || coins <= 0) return null;
  return { ticket: r.ticket, coins, confirmed: r.confirmed === true, refused: typeof r.refused === 'string' ? r.refused : null, balance: int(r.balance) ?? 0 };
}

export async function fetchCoinOffer(): Promise<CoinOffer | null> {
  const { data, error } = await (await signedIn()).rpc('ad_coins_offer');
  if (error) cloudFail(error);
  return cleanCoinOffer(data);
}

/** Opens a standalone ad. 'limit': no paid ads left today; 'off': the offer is switched off; 'account': not a verified account. */
export async function openCoinTicket(): Promise<CoinTicket> {
  const { data, error } = await (await signedIn()).rpc('ad_coins_ticket');
  if (error) {
    if (error.code === '54000') throw new CloudError('limit');
    if (error.code === '55000') throw new CloudError('off');
    if (error.code === 'P0003') throw new CloudError('account');
    cloudFail(error);
  }
  const t = cleanCoinTicket(data);
  if (!t) throw new CloudError('failed');
  return t;
}

/** Waits for AdMob's confirmation of a standalone ad. */
export const coinConfirmation = (ticket: string, patienceMs = 30_000) => poll('ad_coins_status', ticket, cleanCoinTicket, patienceMs);

/** The odds as the page shows them: "x2 50 %, x3 30 %, x5 20 %". */
export const oddsText = (odds: WheelOdd[]) => {
  const total = odds.reduce((n, o) => n + o.weight, 0);
  return odds.map((o) => `x${o.multiplier} ${Math.round((o.weight / total) * 100)} %`).join(', ');
};

/**
 * Where the wheel stops for a result: the middle of that multiplier's slice, plus whole turns.
 * Slices follow the odds in order from the top, clockwise, each as wide as its share.
 */
export function wheelAngle(odds: WheelOdd[], multiplier: number, turns = 5) {
  const total = odds.reduce((s, o) => s + o.weight, 0);
  let start = 0;
  for (const o of odds) {
    const size = (o.weight / total) * 360;
    if (o.multiplier === multiplier) return turns * 360 + (360 - (start + size / 2));
    start += size;
  }
  return turns * 360;
}
