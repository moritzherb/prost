import { useCallback, useDeferredValue, useEffect, useState, type ReactNode } from 'react';
import Avatar from '../components/Avatar';
import BigButton from '../components/BigButton';
import { captchaProblem } from '../components/CloudBits';
import Dice, { Die, fill } from '../components/Dice';
import Glyph from '../components/Glyph';
import { BackIcon, PlusIcon } from '../components/Icons';
import Sheet from '../components/Sheet';
import { RoundButton } from '../components/TopBar';
import { balanceIs, fetchCoins, lastCoins } from '../economy/coins';
import { buyItem, fetchCatalog, lastCatalog, type Catalog } from '../economy/shop';
import { findGame } from '../games/registry';
import { GameGlyph, IconArt } from '../home/AppIcon';
import { t, tx } from '../i18n';
import { buzz } from '../lib/fx';
import { isNative, onNative, productsFrom, storeProducts, toNative, type StoreProduct } from '../lib/native';
import { backTo, navigate, paths } from '../lib/router';
import { tintTop } from '../lib/themeColor';
import { CloudError, cloudOn } from '../net/cloud';
import { useProfile } from '../net/profile';
import { FEATURES, unlocked, type FeatureId } from '../premium/catalog';
import { lookPreview, SECTIONS as LOOKS } from '../premium/Collection';
import { COSMETICS, owns, selectCosmetic, selectedCosmetic, shopId, type Cosmetic, type CosmeticCategory } from '../premium/cosmetics';
import type { Entitlement } from '../premium/entitlements';
import { periodText, premiumOnly } from '../premium/Paywall';
import { openPaywall } from '../premium/paywallStore';
import { useEntitlements } from '../premium/store';
import { fetchSeason, lastSeason, reached, toNext, type Season } from '../progress/season';
import { HubRow } from './HubPage';
import { ShopCard } from './ShopCard';
import Wallet from './Wallet';

/** The top of the Store's own ground (global.css .shop), for the strip under the clock. */
const GROUND = '#121211';

/** The shelves with looks, in the order shown; every kind of look is on one of them. */
export const SECTIONS: { title: string; looks: CosmeticCategory[] }[] = [
  { title: tx('Cards'), looks: ['card-back', 'talk-card', 'fantasy', 'reveal'] },
  { title: tx('Dice'), looks: ['dice', 'box', 'throw'] },
  { title: tx('Tables and boards'), looks: ['table', 'ttt', 'party-world', 'quiz', 'wheel'] },
  { title: tx('Horse Race'), looks: ['race-figure', 'race-track', 'race-show'] },
];

export interface Good {
  look: Cosmetic;
  /** In Dice, the server's; undefined: not for sale for Dice (Premium has it). */
  price?: number;
}

/** What a shelf holds: the looks that aren't free. One made for the shop or a season only while it's sold or owned. */
export const goods = (looks: CosmeticCategory[], catalog: Catalog | null, owned: ReadonlySet<Entitlement>): Good[] =>
  looks
    .flatMap((cat) => COSMETICS.filter((c) => c.category === cat && c.requires != null))
    .map((look) => ({ look, price: catalog?.items.find((i) => i.id === shopId(look))?.price }))
    .filter(({ look, price }) => look.requires === 'premium' || price !== undefined || owns(look, owned));

/** Each game's Premium features, in the catalog's order (the Hub's own entries are not a game's). */
export function premiumByGame() {
  const by = new Map<string, FeatureId[]>();
  for (const id of Object.keys(FEATURES) as FeatureId[]) {
    const area = FEATURES[id].area;
    if (!findGame(area)) continue;
    by.set(area, [...(by.get(area) ?? []), id]);
  }
  return [...by].map(([game, features]) => ({ game: findGame(game)!, features }));
}

const PremiumFoot = () => (
  <span className="shop-crown">
    <Glyph name="crown" />
    <span className="sr-only">{t('Premium')}</span>
  </span>
);

/** What Premium costs in the store, every plan of it: by the month or by the year. */
export const premiumPrice = (products: StoreProduct[] | null) =>
  products
    ?.filter((p) => p.period)
    .map((p) => `${p.price} ${periodText(p.period)}`.replace(/ /g, '\u00a0'))
    .join(` ${t('or')} `) || t('See what’s on offer');

/** What No Ads costs, while it is the only one-time purchase (the same shortcut as in Paywall.tsx). */
const noAdsPrice = (products: StoreProduct[] | null) => {
  const once = products?.filter((p) => !p.period) ?? [];
  return once.length === 1 ? once[0].price : t('See what’s on offer');
};

/**
 * #/hub/store: looks for Dice, Premium, No Ads and, behind the "+", the wallet. Prices in Dice and
 * ownership are the server's, prices in money the App Store's or Google Play's; nothing here is priced by the app.
 */
export default function ShopPage() {
  const owned = useEntitlements();
  const { profile } = useProfile();
  const [catalog, setCatalog] = useState<Catalog | null>(() => lastCatalog.get() ?? null);
  const [balance, showBalance] = useState<number | null>(() => lastCoins.get()?.balance ?? null);
  const setBalance = useCallback((n: number) => (balanceIs(n), showBalance(n)), []);
  // undefined: the server hasn't said; null: no season runs.
  const [season, setSeason] = useState<Season | null | undefined>(cloudOn ? lastSeason.get : null);
  const [products, setProducts] = useState(premiumOnly(storeProducts ?? null));
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<Good | null>(null);
  const [wallet, setWallet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The look just asked for with too few Dice: for a moment it is grey, shakes and says so.
  const [short, setShort] = useState<Good | null>(null);
  const [, setPicks] = useState(0);
  // The shelves below the first screen are drawn right after it: all at once held the page's first frame.
  const below = useDeferredValue(true, false);

  const load = useCallback(async () => {
    setError(null);
    void fetchSeason().then(setSeason, () => undefined);
    try {
      const [c, w] = await Promise.all([fetchCatalog(), fetchCoins()]);
      setCatalog(c);
      setBalance(w.balance);
    } catch (e) {
      setError(captchaProblem(e) ?? t('That didn’t work. Try again.'));
    }
  }, [setBalance]);
  useEffect(() => {
    if (cloudOn) void load();
  }, [load]);
  useEffect(() => tintTop(GROUND), []);
  useEffect(() => {
    if (!short) return;
    const id = setTimeout(() => setShort(null), 1600);
    return () => clearTimeout(id);
  }, [short]);
  useEffect(() => {
    if (!isNative) return;
    const stop = onNative((msg) => msg.type === 'products' && setProducts(premiumOnly(productsFrom(msg.items))));
    if (storeProducts === undefined) toNative({ type: 'products' });
    return stop;
  }, []);

  const use = (look: Cosmetic) => selectCosmetic(look.category, look.id, owned) && setPicks((n) => n + 1);

  const refuse = (g: Good) => {
    buzz([30, 60, 30]);
    setShort(g);
  };

  const buy = async (g: Good) => {
    if (short === g) return;
    setProblem(null);
    if (g.price! > balance!) return refuse(g);
    setBusy(true);
    try {
      setBalance((await buyItem(shopId(g.look))).balance);
    } catch (e) {
      const kind = e instanceof CloudError ? e.kind : 'failed';
      if (kind === 'coins') refuse(g);
      else
        setProblem(
          kind === 'not-found'
            ? t('This look isn’t for sale any more.')
            : kind === 'offline'
              ? t('You’re offline. Nothing was charged.')
              : t('That didn’t work. Nothing was charged. Try again.'),
        );
      if (kind === 'coins' || kind === 'not-found') void load();
    }
    setBusy(false);
  };

  const lookCard = ({ look, price }: Good, shelf: string) => {
    const mine = owns(look, owned);
    const inUse = mine && selectedCosmetic(look.category, owned) === look.id;
    const kind = LOOKS[look.category];
    const foot: ReactNode = inUse ? t('In use') : mine ? t('Use') : price === undefined ? <PremiumFoot /> : <Dice n={price} />;
    const tap = mine ? () => use(look) : price === undefined ? () => openPaywall(kind.feature) : () => (setProblem(null), setPick({ look, price }));
    return <ShopCard key={`${look.category}.${look.id}`} name={t(look.name)} kind={kind.title === shelf ? undefined : t(kind.title)} art={lookPreview(look)} foot={foot} owned={inUse} onClick={inUse ? undefined : tap} />;
  };

  const premium = owned.has('premium');
  const next = season ? toNext(season) : null;
  const got = !!pick && owns(pick.look, owned);
  return (
    // (Tall meanwhile, so coming back lands where the page was left.)
    <main className="screen hub-page shop" style={below ? undefined : { minHeight: 9000 }}>
      <div className="screen-head">
        <header className="top-bar shop-top">
          <div className="top-bar-side">
            <RoundButton onClick={() => navigate(backTo(paths.hub()))} label={t('Back')}>
              <BackIcon />
            </RoundButton>
          </div>
          <button type="button" className="shop-me" aria-label={t('My Profile')} onClick={() => navigate(paths.hub('profile'), paths.hub('store'))}>
            <Avatar name={profile.name} color={profile.color} photo={profile.photo} />
          </button>
          <button
            type="button"
            className="shop-level"
            aria-label={[season && (next ? t('Level {level}, {n} of {all} XP', { level: reached(season), n: next.have, all: next.need }) : t('Level {n}', { n: reached(season) })), season === null && t('No season'), t('Season Pass')].filter(Boolean).join('. ')}
            onClick={() => navigate(paths.hub('pass'), paths.hub('store'))}
          >
            <span className="shop-level-text">
              <b>{season ? t('Level {n}', { n: reached(season) }) : season === null ? t('No season') : ''}</b>
              {season && <span>{t('{n} XP', { n: next ? `${next.have}/${next.need}` : season.xp })}</span>}
            </span>
            <span className="shop-xp">
              <i style={{ transform: `scaleX(${next ? next.have / Math.max(1, next.need) : season ? 1 : 0})` }} />
            </span>
          </button>
          <button type="button" className="shop-dice" onClick={() => setWallet(true)}>
            <span className="sr-only">{t('Wallet')} </span>
            {balance === null ? <Die /> : <Dice n={balance} />}
            <span className="shop-plus" aria-hidden="true">
              <PlusIcon />
            </span>
          </button>
        </header>
      </div>
      <h1 className="large-title">{t('Store')}</h1>

      {!cloudOn && <p className="notice">{t('The Store needs the prost server, which this copy of the app isn’t connected to.')}</p>}
      {error && (
        <>
          <p className="notice bad" role="status">
            {error}
          </p>
          <BigButton variant="light" onClick={() => void load()}>
            {t('Try again')}
          </BigButton>
        </>
      )}

      <section className="shop-offers">
        <button type="button" className="shop-premium" onClick={() => openPaywall()}>
          <span className="section-title">{t('prost Premium')}</span>
          <span>{t('Premium modes and looks, no ads')}</span>
          <b>{premium ? t('Active') : premiumPrice(products)}</b>
          <Glyph name="crown" />
        </button>
        <div className="settings-list">
          <HubRow
            icon="ban"
            label={t('No Ads')}
            hint={t('One payment, no subscription')}
            trailing={<span className="shop-price">{premium ? t('Included in Premium') : owned.has('no_ads') ? t('Active') : noAdsPrice(products)}</span>}
            onClick={() => openPaywall('no_ads')}
          />
        </div>
      </section>

      {(below ? SECTIONS : SECTIONS.slice(0, 1)).map((s) => (
        <section key={s.title} className="shop-section">
          <h2 className="section-title">{t(s.title)}</h2>
          <div className="shop-shelf">{goods(s.looks, catalog, owned).map((g) => lookCard(g, s.title))}</div>
        </section>
      ))}

      {below && <section className="shop-section">
        <h2 className="section-title">{t('Modes')}</h2>
        <div className="settings-list">
          {premiumByGame().map(({ game, features }) => {
            const mine = unlocked(features[0], owned);
            return (
              <HubRow
                key={game.id}
                icon={
                  <IconArt color={game.color}>
                    <GameGlyph game={game} />
                  </IconArt>
                }
                label={t(game.name)}
                hint={features.map((f) => t(FEATURES[f].name)).join(', ')}
                trailing={<span className="shop-price">{mine ? t('Play') : <PremiumFoot />}</span>}
                onClick={() => (mine ? navigate(paths.game(game.id), paths.hub('store')) : openPaywall(features[0]))}
              />
            );
          })}
        </div>
      </section>}

      <Sheet open={!!pick} onClose={() => !busy && setPick(null)} title={pick ? t(pick.look.name) : ''} closeLabel={got ? t('Done') : t('Cancel')}>
        {pick && balance !== null && (
          <div className="shop-confirm">
            <span className={`shop-card-art${short === pick ? ' short' : ''}`}>
              {lookPreview(pick.look)}
              {short === pick && (
                <b className="shop-short" role="alert">
                  {fill(t('Not enough {dice}'), { dice: <Die /> })}
                </b>
              )}
            </span>
            {got ? (
              <>
                <p className="lead" role="status">
                  {t('{name} is yours. Use it here or in Collection & Studio.', { name: t(pick.look.name) })}
                </p>
                <BigButton onClick={() => (use(pick.look), setPick(null))}>{t('Use it now')}</BigButton>
              </>
            ) : (
              <>
                {problem && (
                  <p className="notice bad" role="status">
                    {problem}
                  </p>
                )}
                <BigButton busy={busy} onClick={() => void buy(pick)}>
                  {fill(t('Buy for {price}'), { price: <Dice n={pick.price!} /> })}
                </BigButton>
              </>
            )}
          </div>
        )}
      </Sheet>
      <Wallet open={wallet} onClose={() => setWallet(false)} balance={balance} onBalance={setBalance} />
    </main>
  );
}
