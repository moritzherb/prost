import { native, onNative, toNative } from '../lib/native';
import { CloudError, cloudFail, cloudUserId, signedIn } from '../net/cloud';

/*
 * Rewarded ads and the Wheel of Luck (docs/PHASE5_ECONOMY.md 5.7,
 * supabase/migrations/20261226000000_rewarded_ads.sql). The server issues a ticket that says what
 * the ad pays, the store app shows the ad with that ticket, and AdMob's signed callback to the
 * server pays it. This side only asks for the ticket, starts the ad and reads the outcome; the
 * wheel's result is the server's roll, which the animation then shows.
 */

export type AdPurpose = 'coins' | 'wheel';
export interface WheelOdd {
  multiplier: number;
  weight: number;
}
export interface AdOffer {
  /** Dice Coins for one ad; null: the offer is off. */
  coins: number | null;
  wheel: boolean;
  /** Ads left today (null: ads are off). */
  left: number | null;
  /** When the next ad may start (ms), if a cooldown runs. */
  nextAt: number | null;
  /** A won multiplier waiting for the next game that pays coins. */
  multiplier: { value: number; expiresAt: number } | null;
  odds: WheelOdd[];
}
export interface AdOutcome {
  purpose: AdPurpose;
  /** Paid by the server (false: AdMob's confirmation didn't come in time, or it was refused). */
  paid: boolean;
  /** 'limit', 'expired' or 'waiting' when the server refused; 'timeout' when nothing came. */
  refused: string | null;
  coins: number | null;
  multiplier: number | null;
  balance: number | null;
}

const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null);
const time = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? Date.parse(v) : null);

export function cleanOffer(raw: unknown): AdOffer | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const m = (r.multiplier ?? null) as Record<string, unknown> | null;
  const value = m ? int(m.value) : null;
  const expiresAt = m ? time(m.expires_at) : null;
  const coins = int(r.coins);
  return {
    coins: coins !== null && coins > 0 ? coins : null,
    wheel: r.wheel === true,
    left: int(r.left),
    nextAt: time(r.next_at),
    multiplier: value !== null && value > 1 && expiresAt !== null ? { value, expiresAt } : null,
    odds: (Array.isArray(r.odds) ? r.odds : []).flatMap((o) => {
      const x = (o ?? {}) as Record<string, unknown>;
      const multiplier = int(x.multiplier);
      const weight = int(x.weight);
      return multiplier !== null && weight !== null && multiplier > 0 && weight > 0 ? [{ multiplier, weight }] : [];
    }),
  };
}

/** Whether this phone can show a rewarded ad at all (the store app, a version that has them). */
export const adsHere = () => native?.rewarded === true;

export async function fetchOffer(): Promise<AdOffer> {
  const { data, error } = await (await signedIn()).rpc('ad_offer');
  if (error) cloudFail(error);
  const o = cleanOffer(data);
  if (!o) throw new CloudError('failed');
  return o;
}

/** How the store app's ad ended for this ticket. */
function adResult(ticket: string): Promise<'earned' | 'closed' | 'unavailable'> {
  return new Promise((resolve) => {
    const stop = onNative((msg) => {
      if (msg.type !== 'rewarded' || msg.ticket !== ticket) return;
      stop();
      resolve(msg.result);
    });
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The whole round: a ticket, the ad, then the server's outcome (AdMob's callback usually lands
 * within seconds; asked every 1.5 s for up to `patienceMs`). 'closed' or 'unavailable' when no ad
 * was watched to the end: nothing is paid then.
 */
export async function watchAd(purpose: AdPurpose, patienceMs = 30_000): Promise<AdOutcome | 'closed' | 'unavailable'> {
  const client = await signedIn();
  const user = await cloudUserId();
  if (!user) throw new CloudError('failed');
  const { data, error } = await client.rpc('ad_ticket', { p_purpose: purpose });
  if (error) {
    // Over today's limit, in the cooldown, off, or a multiplier already waiting.
    if (error.code === '54000' || error.code === '55000') throw new CloudError('limit');
    cloudFail(error);
  }
  const ticket = (data as { ticket?: unknown } | null)?.ticket;
  if (typeof ticket !== 'string') throw new CloudError('failed');
  const ended = adResult(ticket);
  toNative({ type: 'rewarded', ticket, userId: user });
  const result = await ended;
  if (result !== 'earned') return result;
  const until = Date.now() + patienceMs;
  for (;;) {
    const { data: s, error: e } = await client.rpc('ad_status', { p_ticket: ticket });
    const st = (s ?? {}) as Record<string, unknown>;
    if (!e && st.confirmed === true) {
      const refused = typeof st.refused === 'string' ? st.refused : null;
      return { purpose, paid: !refused, refused, coins: int(st.coins), multiplier: int(st.multiplier), balance: int(st.balance) };
    }
    if (Date.now() > until) return { purpose, paid: false, refused: 'timeout', coins: null, multiplier: null, balance: null };
    await wait(1500);
  }
}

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
