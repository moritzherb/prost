import { useEffect, useState } from 'react';
import Glyph from '../components/Glyph';
import Sheet from '../components/Sheet';
import { findGame } from '../games/registry';
import { t, tx } from '../i18n';
import { cloudOn, cloudUserId } from '../net/cloud';
import { openLegal } from '../lib/legal';
import { isNative, onNative, productsFrom, storeProducts, toNative, type PurchaseResult, type StoreProduct } from '../lib/native';
import { FEATURES, type FeatureId } from './catalog';
import { closePaywall, usePaywall } from './paywallStore';
import { setDevEntitlements, useEntitlements } from './store';

export type PaywallState = 'idle' | 'loading' | 'busy' | PurchaseResult;

export interface PaywallProps {
  feature?: FeatureId;
  /** The store's products; null: none configured. */
  products: StoreProduct[] | null;
  state: PaywallState;
  /** In the store app (a browser can't buy). */
  native: boolean;
  onBuy: (id: string) => void;
  onRestore: () => void;
  onManage: () => void;
}

/** "per month", "every 3 months": the store's ISO period in words. */
export function periodText(period: string | undefined) {
  const m = /^P(\d+)([DWMY])$/.exec(period ?? '');
  if (!m) return '';
  const n = Number(m[1]);
  const unit = { D: 'day', W: 'week', M: 'month', Y: 'year' }[m[2] as 'D' | 'W' | 'M' | 'Y'];
  if (n === 1) return { day: t('per day'), week: t('per week'), month: t('per month'), year: t('per year') }[unit];
  return { day: t('every {n} days', { n }), week: t('every {n} weeks', { n }), month: t('every {n} months', { n }), year: t('every {n} years', { n }) }[unit];
}

/** What Premium unlocks today, from the catalog: never more than the app has. */
function benefits() {
  const games = [...new Set(Object.values(FEATURES).map((f) => f.area))].filter((a) => findGame(a));
  const other = Object.values(FEATURES).filter((f) => !findGame(f.area));
  return [t('No ads'), ...games.map((a) => t('Premium modes in {game}', { game: t(findGame(a)!.name) })), ...other.map((f) => t(f.name))];
}

const STATUS: Partial<Record<PaywallState, string>> = {
  loading: tx('Asking the store…'),
  pending: tx('Your purchase is waiting for the store. Premium turns on once it’s through.'),
  ok: tx('Premium is on. Enjoy!'),
  restored: tx('Purchases restored.'),
  cancelled: tx('Purchase cancelled. Nothing was charged.'),
  error: tx('The purchase didn’t go through. Check your connection and try again.'),
};

export function PaywallBody({ feature, products, state, native, onBuy, onRestore, onManage }: PaywallProps) {
  const f = feature ? FEATURES[feature] : null;
  const busy = state === 'busy' || state === 'loading';
  const status = STATUS[state];
  return (
    <div className="paywall">
      {f && (
        <div className="paywall-feature">
          <span className="premium-badge" aria-hidden="true">
            <Glyph name="lock" />
            {t('Premium')}
          </span>
          <h3 className="paywall-feature-name">{t(f.name)}</h3>
          <p className="paywall-feature-text">{t(f.description)}</p>
        </div>
      )}

      <ul className="paywall-benefits">
        {benefits().map((b) => (
          <li key={b}>
            <Glyph name="check" />
            {b}
          </li>
        ))}
        <li className="paywall-free">{t('Every game stays free to play.')}</li>
      </ul>

      {!native ? (
        <p className="paywall-note">{t('Premium is bought in the prost! app for iPhone and Android, not in the browser.')}</p>
      ) : (
        <>
          {status && (
            <p className={`paywall-status ${state}`} role="status">
              {t(status)}
            </p>
          )}
          {products === null ? (
            state !== 'loading' && <p className="paywall-note">{t('Not available yet. Premium is coming to the store soon.')}</p>
          ) : (
            <div className="paywall-products">
              {products.map((p) => (
                <button key={p.id} type="button" className="paywall-product" disabled={busy} onClick={() => onBuy(p.id)}>
                  <span className="paywall-product-title">{p.title}</span>
                  <span className="paywall-product-price">
                    {p.price}
                    {p.period && <span className="paywall-product-period"> {periodText(p.period)}</span>}
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className="paywall-links">
            <button type="button" className="text-btn" disabled={busy} onClick={onRestore}>
              {t('Restore purchases')}
            </button>
            <button type="button" className="text-btn" onClick={onManage}>
              {t('Manage subscription')}
            </button>
          </div>
          {products !== null && products.length > 0 && (
            <p className="paywall-legal">{t('Payment goes through your App Store or Google Play account. A subscription renews on its own until you cancel it in your store account.')}</p>
          )}
        </>
      )}
      <div className="paywall-links">
        <button type="button" className="text-btn" onClick={() => openLegal('terms')}>
          {t('Terms of use')}
        </button>
        <button type="button" className="text-btn" onClick={() => openLegal()}>
          {t('Privacy policy')}
        </button>
      </div>
    </div>
  );
}

/** The Premium sheet, mounted once (App.tsx); openPaywall() shows it. */
export default function Paywall() {
  const { open, feature } = usePaywall();
  const [products, setProducts] = useState<StoreProduct[] | null>(storeProducts ?? null);
  const [state, setState] = useState<PaywallState>('idle');
  // Buying waits until the store app knows who buys (so the server can see the purchase).
  const [linked, setLinked] = useState(!cloudOn);

  useEffect(() => {
    if (!open || !isNative) return;
    // A purchase still running stays busy (no second Buy while the store answers).
    setState((s) => (s === 'busy' ? s : storeProducts === undefined ? 'loading' : 'idle'));
    const stop = onNative((msg) => {
      if (msg.type === 'products') {
        setProducts(productsFrom(msg.items));
        setState((s) => (s === 'loading' ? 'idle' : s));
      }
      if (msg.type === 'purchase') setState(msg.result);
    });
    toNative({ type: 'products' });
    // Purchases are made under this phone's backend id, so the server learns about them. Without
    // a backend (offline), buying still works: the purchase is linked on a later start.
    void cloudUserId().then((userId) => {
      if (userId) toNative({ type: 'identity', userId });
      setLinked(true);
    });
    return stop;
  }, [open]);

  return (
    <Sheet open={open} onClose={closePaywall} title={t('prost! Premium')} closeLabel={t('Not now')}>
      <PaywallBody
        feature={feature}
        products={products}
        state={linked ? state : 'loading'}
        native={isNative}
        onBuy={(product) => {
          setState('busy');
          toNative({ type: 'buy', product });
        }}
        onRestore={() => {
          setState('busy');
          toNative({ type: 'restore' });
        }}
        onManage={() => toNative({ type: 'manage' })}
      />
      {import.meta.env.DEV && <DevSimulator />}
    </Sheet>
  );
}

/** Development builds only (Vite drops it from production): pretend to own Premium, or nothing. */
function DevSimulator() {
  const owned = useEntitlements();
  const on = owned.has('premium');
  return (
    <button type="button" className="text-btn" onClick={() => setDevEntitlements(on ? [] : ['premium'])}>
      DEV: {on ? 'drop simulated Premium' : 'simulate Premium'}
    </button>
  );
}
