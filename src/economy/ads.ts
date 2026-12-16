import { native, onNative, toNative } from '../lib/native';
import { CloudError, cloudFail, cloudUserId, signedIn } from '../net/cloud';

/*
 * The post-game rewarded ad and the Wheel of Luck (docs/PHASE5_ECONOMY.md, "Corrections",
 * supabase/migrations/20261228000000_economy_corrections.sql). A finished game has paid its coins
 * already. If the player chooses the ad, the server opens a ticket for that game and rolls the
 * wheel right then; the page turns the wheel to that result, the store app shows the ad with the
 * ticket, and AdMob's signed callback to the server pays the game's coins x (multiplier - 1) on
 * top. This side never picks a result and never pays anything.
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
  if (typeof r.ticket !== 'string' || !UUID.test(r.ticket) || base === null || base <= 0 || multiplier === null || multiplier < 1 || bonus === null) return null;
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
      return multiplier !== null && weight !== null && multiplier > 0 && weight > 0 ? [{ multiplier, weight }] : [];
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

/** Waits for AdMob's confirmation to reach the server (asked every 1.5 s for up to `patienceMs`). */
export async function confirmation(ticket: string, patienceMs = 30_000): Promise<AdTicket | 'timeout'> {
  const client = await signedIn();
  const until = Date.now() + patienceMs;
  for (;;) {
    const { data, error } = await client.rpc('ad_status', { p_ticket: ticket });
    const t = error ? null : cleanTicket(data);
    if (t?.confirmed) return t;
    if (Date.now() > until) return 'timeout';
    await wait(1500);
  }
}

/** The odds as the page shows them: "x1 40 %, x2 30 %, ...". */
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
