/*
 * What a user owns, as the store app reports it. The payment provider only knows these few ids;
 * which game feature needs which one is the app's own business (catalog.ts).
 *   premium            – the subscription: No Ads, every Premium feature, every season's Premium
 *                        track while it runs, and every item except those sold only on their own
 *   no_ads             – the standalone No Ads purchase: nothing else
 *   season_pass:<id>   – one season's Premium track
 *   item:<id>          – one pack (a quiz pack, a design pack, …)
 */
export type Entitlement = 'premium' | 'no_ads' | `season_pass:${string}` | `item:${string}`;

const SHAPE = /^(premium|no_ads|(season_pass|item):[a-z0-9][a-z0-9._-]{0,63})$/;

export const isEntitlement = (x: unknown): x is Entitlement => typeof x === 'string' && SHAPE.test(x);

/**
 * Items the subscription does not include (sold only on their own). Empty until the owner decides
 * otherwise: Premium is the strongest bundle.
 */
export const SOLD_SEPARATELY: readonly Entitlement[] = [];

/** Whether owning `owned` gives `required`. */
export function grants(owned: ReadonlySet<Entitlement>, required: Entitlement, separately: readonly Entitlement[] = SOLD_SEPARATELY): boolean {
  if (owned.has(required)) return true;
  if (!owned.has('premium')) return false;
  if (required === 'no_ads' || required.startsWith('season_pass:')) return true;
  return required.startsWith('item:') && !separately.includes(required);
}
