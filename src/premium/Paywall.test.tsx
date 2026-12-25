import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { StoreProduct } from '../lib/native';
import { PaywallBody, premiumOnly, purchaseState, type PaywallProps } from './Paywall';
import { LockBadge, Locked } from './PremiumLock';

const noop = () => {};
const base: PaywallProps = { products: null, state: 'idle', native: true, onBuy: noop, onRestore: noop, onManage: noop };
const html = (p: Partial<PaywallProps>) => renderToStaticMarkup(<PaywallBody {...base} {...p} />);
const sub: StoreProduct = { id: 'premium_monthly', title: 'prost Premium', price: '4,99 €', period: 'P1M' };

describe('paywall', () => {
  it('says nothing is for sale yet when the store has no products, and shows no price', () => {
    const out = html({ products: null });
    expect(out).toContain('Not available yet');
    expect(out).not.toMatch(/[€$£]/);
    expect(out).toContain('Restore purchases');
  });

  it('explains the feature it was opened from', () => {
    const out = html({ feature: 'number-flip.survival' });
    expect(out).toContain('Survival');
    expect(out).toContain('3 lives each.');
  });

  it('names the games with Premium modes and the looks in one line each, so the prices are not far below', () => {
    const lines = html({ products: [sub] }).match(/<li/g)!.length;
    expect(html({})).toMatch(/Premium modes in \d\d games/);
    expect(html({})).not.toContain('Bus Driver');
    expect(html({})).toContain('Premium looks for cards, dice, boards and more');
    expect(html({})).not.toContain('Premium card backs');
    expect(html({})).toContain('Game Night Planner');
    expect(lines).toBeLessThanOrEqual(8);
  });

  it('shows the store’s own price and period', () => {
    const out = html({ products: [sub] });
    expect(out).toContain('4,99 €');
    expect(out).toContain('per month');
  });

  it('No Ads: says what it is, sells the one-time purchase and not the subscription, and promises no Premium', () => {
    const one: StoreProduct = { id: 'no_ads', title: 'No Ads', price: '2,99 €' };
    const out = html({ feature: 'no_ads', products: [sub, one] });
    expect(out).toContain('2,99 €');
    expect(out).not.toContain('4,99 €');
    expect(out).toContain('One payment, no subscription.');
    expect(out).not.toContain('Premium modes in');
    expect(html({ feature: 'no_ads', products: [one], state: 'ok' })).not.toContain('Premium is on');
    expect(html({ feature: 'no_ads', products: null })).toContain('Not available yet.');
    expect(html({ feature: 'no_ads', products: [sub] })).toContain('Not available yet.');
  });

  it('offers the same modes for Dice, in the store app and in a browser, with what went wrong', () => {
    const dice = { price: 3000, busy: false, note: null, onBuy: noop };
    for (const native of [true, false]) {
      expect(html({ native, feature: 'number-flip.survival', dice })).toMatch(/All modes of Number Flip, to keep.*3,000/s);
      expect(html({ native, feature: 'number-flip.survival', dice: { ...dice, note: 'Not enough Dice.' } })).toContain('Not enough Dice.');
      expect(html({ native, feature: 'number-flip.survival' })).not.toContain('to keep');
    }
  });

  it('offers no purchase in a browser', () => {
    const out = html({ native: false, products: [sub] });
    expect(out).toContain('Premium is bought in the prost app');
    expect(out).not.toContain('4,99 €');
    expect(out).not.toContain('Restore purchases');
  });

  it('reports each purchase state', () => {
    expect(html({ state: 'restored' })).toContain('Purchases restored');
    expect(html({ state: 'pending' })).toContain('waiting for the store');
    expect(html({ state: 'cancelled' })).toContain('Purchase cancelled');
    expect(html({ state: 'error' })).toContain('didn’t go through');
    expect(html({ state: 'ok' })).toContain('Premium is on');
  });

  it('a failed restore says what happened and what to do next, not the purchase failure', () => {
    expect(purchaseState('error', 'restore', 0)).toBe('restore-error');
    expect(purchaseState('error', 'buy', 0)).toBe('error');
    const out = html({ state: 'restore-error' });
    expect(out).toContain('Restoring didn’t work');
    expect(out).toContain('signed in to the App Store or Google Play account you bought with');
    expect(out).not.toContain('purchase didn’t go through');
  });

  it('a restore that finds nothing says so, and how to find a purchase made with another account', () => {
    expect(purchaseState('restored', 'restore', 0)).toBe('restored-none');
    expect(purchaseState('restored', 'restore', 1)).toBe('restored');
    // The store app couldn't read what is owned: don't claim nothing was found.
    expect(purchaseState('restored', 'restore', undefined)).toBe('restored');
    expect(html({ state: 'restored-none' })).toContain('No purchases found for this store account');
  });

  it('holds the products’ place while the store answers, then shows the prices', () => {
    const waiting = html({ state: 'loading' });
    expect(waiting).toContain('Asking the store');
    expect(waiting.match(/paywall-product-skel/g)).toHaveLength(2);
    expect(waiting).not.toContain('Not available yet');
    expect(waiting).not.toMatch(/<button[^>]*class="paywall-product"/);
    const done = html({ state: 'idle', products: [sub] });
    expect(done).not.toContain('paywall-product-skel');
    expect(done).toContain('4,99 €');
  });

  it('says something is happening while a purchase or restore runs, and blocks a second tap', () => {
    const out = html({ state: 'busy', products: [sub] });
    expect(out).toContain('One moment');
    expect(out).toMatch(/<button[^>]*class="paywall-product"[^>]*disabled/);
    expect(out).toMatch(/<button[^>]*disabled[^>]*>Restore purchases/);
  });

  it('shows Manage subscription only when there is somewhere to manage it', () => {
    expect(html({ products: [sub] })).not.toContain('Manage subscription');
    expect(html({ products: [sub], manage: true })).toContain('Manage subscription');
    expect(html({ native: false, manage: true })).not.toContain('Manage subscription');
  });
});

describe('lock', () => {
  it('labels the badge for screen readers', () => {
    expect(renderToStaticMarkup(<LockBadge />)).toContain('Premium');
  });

  it('wraps a locked control: muted, labelled, still a button', () => {
    const out = renderToStaticMarkup(
      <Locked feature="number-flip.daily" locked>
        <span>Daily</span>
      </Locked>,
    );
    expect(out).toContain('premium-locked');
    expect(out).toContain('aria-label="Daily challenge. Premium feature, locked. Tap to learn more."');
    expect(out).toMatch(/^<button/);
  });

  it('names the item itself when several share one feature', () => {
    const out = renderToStaticMarkup(
      <Locked feature="cosmetics.card-backs" locked label="Neon">
        <span>Neon</span>
      </Locked>,
    );
    expect(out).toContain('aria-label="Neon. Premium feature, locked. Tap to learn more."');
  });

  it('leaves an unlocked control alone', () => {
    const out = renderToStaticMarkup(
      <Locked feature="number-flip.daily" locked={false}>
        <span>Daily</span>
      </Locked>,
    );
    expect(out).toBe('<span>Daily</span>');
  });
});

describe('locked choice in a radiogroup', () => {
  it('counts as one of the choices for screen readers, never the checked one', () => {
    const out = renderToStaticMarkup(
      <Locked feature="number-flip.daily" locked radio label="Daily">
        Daily
      </Locked>,
    );
    expect(out).toContain('role="radio"');
    expect(out).toContain('aria-checked="false"');
    expect(out).toContain('aria-label="Daily. Premium feature, locked. Tap to learn more."');
    expect(renderToStaticMarkup(<Locked feature="number-flip.daily" locked>x</Locked>)).not.toContain('role=');
  });
});

describe('Dice Coin packages stay out of the Premium sheet', () => {
  it('drops products the store app marked as coin packages', () => {
    const pack: StoreProduct = { id: 'dice_coins_500', title: '500 Dice Coins', price: '0,99 €', coins: true };
    expect(premiumOnly([sub, pack])).toEqual([sub]);
    expect(premiumOnly(null)).toBeNull();
  });
});
