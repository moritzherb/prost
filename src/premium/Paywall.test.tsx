import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { StoreProduct } from '../lib/native';
import { PaywallBody, type PaywallProps } from './Paywall';
import { LockBadge, Locked } from './PremiumLock';

const noop = () => {};
const base: PaywallProps = { products: null, state: 'idle', native: true, onBuy: noop, onRestore: noop, onManage: noop };
const html = (p: Partial<PaywallProps>) => renderToStaticMarkup(<PaywallBody {...base} {...p} />);
const sub: StoreProduct = { id: 'premium_monthly', title: 'prost! Premium', price: '4,99 €', period: 'P1M' };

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

  it('shows the store’s own price and period', () => {
    const out = html({ products: [sub] });
    expect(out).toContain('4,99 €');
    expect(out).toContain('per month');
  });

  it('offers no purchase in a browser', () => {
    const out = html({ native: false, products: [sub] });
    expect(out).toContain('Premium is bought in the prost! app');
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
