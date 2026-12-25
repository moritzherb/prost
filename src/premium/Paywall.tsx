import { useEffect, useRef, useState } from 'react';
import Dice from '../components/Dice';
import Glyph from '../components/Glyph';
import { Skeleton } from '../components/Skeleton';
import Sheet from '../components/Sheet';
import { findGame } from '../games/registry';
import { t, tx } from '../i18n';
import { balanceIs } from '../economy/coins';
import { buyItem, fetchCatalog, lastCatalog } from '../economy/shop';
import { CloudError, cloudOn, cloudUserId, keptUser } from '../net/cloud';
import { openLegal } from '../lib/legal';
import { canManage, isCoinPack, isNative, onNative, productsFrom, storeProducts, toNative, type PurchaseResult, type StoreProduct } from '../lib/native';
import { FEATURES, modesId } from './catalog';
import { closePaywall, usePaywall, type PaywallFor } from './paywallStore';
import { setDevEntitlements, useEntitlements } from './store';

/** The store's answer, and two the page works out after a restore: it failed, or found nothing. */
export type PaywallState = 'idle' | 'loading' | 'no-answer' | 'busy' | PurchaseResult | 'restore-error' | 'restored-none';

/** How long the store and the server may take before the sheet stops waiting for them (ms). */
const PATIENCE = 10_000;

/** What to tell the user after the store answered a purchase or a restore (owned: undefined if unknown). */
export function purchaseState(result: PurchaseResult, action: 'buy' | 'restore', owned: number | undefined): PaywallState {
  if (action !== 'restore') return result;
  if (result === 'error') return 'restore-error';
  if (result === 'restored' && owned === 0) return 'restored-none';
  return result;
}

export interface PaywallProps {
  feature?: PaywallFor;
  /** The store's products; null: none configured. */
  products: StoreProduct[] | null;
  state: PaywallState;
  /** In the store app (a browser can't buy). */
  native: boolean;
  onBuy: (id: string) => void;
  onRestore: () => void;
  /** Where "Manage subscription" can go (a store page for this user's subscription); else no button. */
  manage?: boolean;
  onManage: () => void;
  /** The game's modes for Dice, while the Store sells them: every mode of the game, to keep. */
  dice?: { price: number; busy: boolean; note: string | null; onBuy: () => void };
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

/** What Premium unlocks today, from the catalog: never more than the app has. The Store names each game and look, so one line each does here and the prices stay in sight. */
function benefits() {
  const all = Object.values(FEATURES);
  const games = new Set(all.map((f) => f.area).filter((a) => findGame(a)));
  const other = all.filter((f) => !findGame(f.area) && f.area !== 'collection');
  return [t('No ads'), t('Premium modes in {n} games', { n: games.size }), t('Premium looks for cards, dice, boards and more'), ...other.map((f) => t(f.name))];
}

const STATUS: Partial<Record<PaywallState, string>> = {
  loading: tx('Asking the store…'),
  'no-answer': tx('The store isn’t answering. Check your connection, then open this again.'),
  busy: tx('One moment…'),
  pending: tx('Your purchase is waiting for the store. Premium turns on once it’s through.'),
  ok: tx('Premium is on.'),
  restored: tx('Purchases restored.'),
  cancelled: tx('Purchase cancelled. Nothing was charged.'),
  error: tx('The purchase didn’t go through. Check your connection and try again.'),
  'restore-error': tx('Restoring didn’t work. Check your connection, make sure you’re signed in to the App Store or Google Play account you bought with, and try again.'),
  'restored-none': tx('No purchases found for this store account. Bought with another account? Sign in to it in the App Store or Google Play, then restore again.'),
};

/** The same answers after buying No Ads, which turns no Premium on. */
const NO_ADS_STATUS: typeof STATUS = {
  pending: tx('Your purchase is waiting for the store. The ads go once it’s through.'),
  ok: tx('The ads are off.'),
};

export function PaywallBody({ feature, products: all, state, native, onBuy, onRestore, manage, onManage, dice }: PaywallProps) {
  const noAds = feature === 'no_ads';
  const f = feature && !noAds ? FEATURES[feature] : null;
  // shortcut: the store doesn't say which one-time product is No Ads, so all of them are listed; have it say so once season passes are for sale
  const products = noAds && !all?.some((p) => !p.period) ? null : noAds ? all!.filter((p) => !p.period) : all;
  const busy = state === 'busy' || state === 'loading';
  const status = (noAds && NO_ADS_STATUS[state]) || STATUS[state];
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

      {noAds ? (
        <p className="paywall-feature-text">{t('No more ads between games. One payment, no subscription. Premium includes it.')}</p>
      ) : (
        <ul className="paywall-benefits">
          {benefits().map((b) => (
            <li key={b}>
              <Glyph name="check" />
              {b}
            </li>
          ))}
          <li className="paywall-free">{t('Every game stays free to play.')}</li>
        </ul>
      )}

      {!native ? (
        <p className="paywall-note">{noAds ? t('Purchases are made in the prost app from the App Store or Google Play.') : t('Premium is bought in the prost app for iPhone and Android, not in the browser.')}</p>
      ) : (
        <>
          {status && (
            <p className={`paywall-status ${state}`} role="status">
              {t(status)}
            </p>
          )}
          {products === null ? (
            state === 'loading' ? (
              // Two rows in the products' place, so the sheet doesn't jump when the prices arrive.
              <div className="paywall-products" aria-hidden="true">
                <Skeleton className="paywall-product-skel" />
                <Skeleton className="paywall-product-skel" />
              </div>
            ) : (
              state !== 'no-answer' && <p className="paywall-note">{noAds ? t('Not available yet.') : t('Not available yet. Premium is coming to the store soon.')}</p>
            )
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
            {manage && (
              <button type="button" className="text-btn" onClick={onManage}>
                {t('Manage subscription')}
              </button>
            )}
          </div>
          {products !== null && products.length > 0 && !noAds && (
            <p className="paywall-legal">{t('Payment goes through your App Store or Google Play account. A subscription renews on its own until you cancel it in your store account.')}</p>
          )}
        </>
      )}
      {f && dice && (
        <div className="paywall-products">
          {/* (Not tied to the App Store's answer: Dice are the server's.) */}
          <button type="button" className="paywall-product" disabled={state === 'busy' || dice.busy} onClick={dice.onBuy}>
            <span className="paywall-product-title">{t('All modes of {game}, to keep', { game: t(findGame(f.area)?.name ?? '') })}</span>
            <span className="paywall-product-price">
              <Dice n={dice.price} />
            </span>
          </button>
          {dice.note && (
            <p className="paywall-status error" role="alert">
              {dice.note}
            </p>
          )}
        </div>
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

export const premiumOnly = (items: StoreProduct[] | null) => items && items.filter((p) => !p.coins);

/** The Premium sheet, mounted once (App.tsx); openPaywall() shows it. */
export default function Paywall() {
  const { open, feature } = usePaywall();
  const [products, setProducts] = useState<StoreProduct[] | null>(premiumOnly(storeProducts ?? null));
  const [state, setState] = useState<PaywallState>('idle');
  const [manage, setManage] = useState(canManage);
  // Which the store's next `purchase` answer is for (a restore's failure reads differently).
  const action = useRef<'buy' | 'restore'>('buy');
  // Buying waits until the store app knows who buys (so the server can see the purchase).
  const [linked, setLinked] = useState(!cloudOn);

  // The same modes for Dice, straight from here: going to the Store would leave the room or the setup.
  const game = feature && feature !== 'no_ads' && !FEATURES[feature].cloud ? FEATURES[feature].area : null;
  const [catalog, setCatalog] = useState(() => lastCatalog.get());
  const [paying, setPaying] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const price = game ? catalog?.items.find((i) => i.id === modesId(game))?.price : undefined;
  useEffect(() => {
    setNote(null);
    // (In a browser only for someone the server knows already: looking at Premium makes no guest.)
    if (open && game && cloudOn && (isNative || keptUser())) void fetchCatalog().then(setCatalog, () => undefined);
  }, [open, game]);
  const payDice = async () => {
    setNote(null);
    setPaying(true);
    try {
      balanceIs((await buyItem(modesId(game!))).balance);
      closePaywall();
    } catch (e) {
      const kind = e instanceof CloudError ? e.kind : 'failed';
      setNote(kind === 'coins' ? t('Not enough Dice.') : kind === 'offline' ? t('You’re offline. Nothing was charged.') : t('That didn’t work. Nothing was charged. Try again.'));
    }
    setPaying(false);
  };

  // Listens while the sheet is closed too: a purchase answer that arrives after a close still
  // clears "busy" (else Buy and Restore would stay disabled until the app restarts).
  useEffect(() => {
    if (!isNative) return;
    return onNative((msg) => {
      if (msg.type === 'products') {
        // Dice Coin packages are sold on the Dice Coins page, never as part of Premium.
        setProducts(premiumOnly(productsFrom(msg.items)));
        setState((s) => (s === 'loading' || s === 'no-answer' ? 'idle' : s));
      }
      if (msg.type === 'purchase' && !isCoinPack(msg.product)) setState(purchaseState(msg.result, action.current, msg.owned));
      if (msg.type === 'manage') setManage(msg.available === true);
    });
  }, []);

  useEffect(() => {
    if (!open || !isNative) return;
    // A purchase still running stays busy (no second Buy while the store answers).
    setState((s) => (s === 'busy' ? s : storeProducts === undefined ? 'loading' : 'idle'));
    setManage(canManage);
    toNative({ type: 'products' });
    // Purchases are made under this phone's backend id, so the server learns about them. Without
    // a backend (offline), buying still works: the purchase is linked on a later start.
    void cloudUserId().then((userId) => {
      if (userId) toNative({ type: 'identity', userId });
      setLinked(true);
    });
    const late = window.setTimeout(() => {
      setLinked(true);
      setState((s) => (s === 'loading' ? 'no-answer' : s));
    }, PATIENCE);
    return () => window.clearTimeout(late);
  }, [open]);

  // Mounted over every screen: when another one shows (swiped back under it), the sheet goes too.
  useEffect(() => {
    if (!open) return;
    window.addEventListener('hashchange', closePaywall);
    return () => window.removeEventListener('hashchange', closePaywall);
  }, [open]);

  return (
    <Sheet open={open} onClose={closePaywall} title={feature === 'no_ads' ? t('No Ads') : t('prost Premium')} closeLabel={t('Not now')}>
      <PaywallBody
        feature={feature}
        products={products}
        state={linked ? state : 'loading'}
        native={isNative}
        manage={manage}
        onBuy={(product) => {
          action.current = 'buy';
          setState('busy');
          toNative({ type: 'buy', product });
        }}
        onRestore={() => {
          action.current = 'restore';
          setState('busy');
          toNative({ type: 'restore' });
        }}
        onManage={() => toNative({ type: 'manage' })}
        dice={price === undefined ? undefined : { price, busy: paying, note, onBuy: () => void payDice() }}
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
