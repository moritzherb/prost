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
import { FEATURES, modesId, unlocked, type FeatureId } from '../premium/catalog';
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
  /** In Dice, the server's; undefined: not for sale for Dice. */
  price?: number;
}

/** What the buy window is open for: a look, or all the modes of a game. */
interface Pick {
  /** The Store's id for it (shop_buy). */
  id: string;
  name: string;
  art: ReactNode;
  price: number;
  /** A game's modes: their names. */
  modes?: string[];
  owned: (o: ReadonlySet<Entitlement>) => boolean;
  use: () => void;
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

/** Premium has it: alone where it costs no Dice, beside the price where it does. */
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
 * #/hub/store: looks and games' modes for Dice, Premium, No Ads and, behind the "+", the wallet. Prices in Dice and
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
  const [pick, setPick] = useState<Pick | null>(null);
  const [wallet, setWallet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // What was just asked for with too few Dice: for a moment it is grey, shakes and says so.
  const [short, setShort] = useState<Pick | null>(null);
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

  // (Asks what is owned at the tap: the buy window was opened before the look was bought.)
  const use = (look: Cosmetic) => selectCosmetic(look.category, look.id) && setPicks((n) => n + 1);

  const refuse = (p: Pick) => {
    buzz([30, 60, 30]);
    setShort(p);
  };

  const buy = async (p: Pick) => {
    if (short === p) return;
    setProblem(null);
    if (p.price > balance!) return refuse(p);
    setBusy(true);
    try {
      setBalance((await buyItem(p.id)).balance);
    } catch (e) {
      const kind = e instanceof CloudError ? e.kind : 'failed';
      if (kind === 'coins') refuse(p);
      else
        setProblem(
          kind === 'not-found'
            ? t('This isn’t for sale any more.')
            : kind === 'offline'
              ? t('You’re offline. Nothing was charged.')
              : t('That didn’t work. Nothing was charged. Try again.'),
        );
      if (kind === 'coins' || kind === 'not-found') void load();
    }
    setBusy(false);
  };

  const ask = (p: Pick) => {
    setProblem(null);
    setPick(p);
  };

  const lookCard = ({ look, price }: Good, shelf: string) => {
    const mine = owns(look, owned);
    const inUse = mine && selectedCosmetic(look.category, owned) === look.id;
    const kind = LOOKS[look.category];
    const foot: ReactNode = inUse ? (
      t('In use')
    ) : mine ? (
      t('Use')
    ) : (
      <>
        {price !== undefined && <Dice n={price} />}
        {look.requires === 'premium' && <PremiumFoot />}
      </>
    );
    const tap = mine
      ? () => use(look)
      : price === undefined
        ? () => openPaywall(kind.feature)
        : () => ask({ id: shopId(look), name: t(look.name), art: lookPreview(look), price, owned: (o) => owns(look, o), use: () => use(look) });
    return <ShopCard key={`${look.category}.${look.id}`} name={t(look.name)} kind={kind.title === shelf ? undefined : t(kind.title)} art={lookPreview(look)} foot={foot} owned={inUse} onClick={inUse ? undefined : tap} />;
  };

  const premium = owned.has('premium');
  const next = season ? toNext(season) : null;
  const got = !!pick && pick.owned(owned);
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
            const price = catalog?.items.find((i) => i.id === modesId(game.id))?.price;
            const play = () => navigate(paths.game(game.id), paths.hub('store'));
            const art = (
              <IconArt color={game.color}>
                <GameGlyph game={game} />
              </IconArt>
            );
            // Sharing Party boards is the server's to allow, with Premium only: it is not in the pack for Dice.
            const modes = features.filter((f) => !FEATURES[f].cloud).map((f) => t(FEATURES[f].name));
            return (
              <HubRow
                key={game.id}
                icon={art}
                label={t(game.name)}
                hint={features.map((f) => t(FEATURES[f].name)).join(', ')}
                trailing={
                  <span className="shop-price">
                    {mine ? (
                      t('Play')
                    ) : (
                      <>
                        {price !== undefined && <Dice n={price} />}
                        <PremiumFoot />
                      </>
                    )}
                  </span>
                }
                onClick={
                  mine
                    ? play
                    : price === undefined
                      ? () => openPaywall(features[0])
                      : () => ask({ id: modesId(game.id), name: t(game.name), art, price, modes, owned: (o) => unlocked(features[0], o), use: play })
                }
              />
            );
          })}
        </div>
      </section>}

      <Sheet open={!!pick} onClose={() => !busy && setPick(null)} title={pick?.name ?? ''} closeLabel={got ? t('Done') : t('Cancel')}>
        {pick && balance !== null && (
          <div className="shop-confirm">
            <span className={`shop-card-art${short === pick ? ' short' : ''}`}>
              {pick.art}
              {short === pick && (
                <b className="shop-short" role="alert">
                  {fill(t('Not enough {dice}'), { dice: <Die /> })}
                </b>
              )}
            </span>
            {pick.modes && (
              <ul className="shop-modes">
                {pick.modes.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}
            {got ? (
              <>
                <p className="lead" role="status">
                  {pick.modes ? t('These modes are yours. You find them where you set up the game.') : t('{name} is yours. Use it here or in Collection & Studio.', { name: pick.name })}
                </p>
                <BigButton onClick={() => (pick.use(), setPick(null))}>{pick.modes ? t('Play') : t('Use it now')}</BigButton>
              </>
            ) : (
              <>
                {problem && (
                  <p className="notice bad" role="status">
                    {problem}
                  </p>
                )}
                <BigButton busy={busy} onClick={() => void buy(pick)}>
                  {fill(t('Buy for {price}'), { price: <Dice n={pick.price} /> })}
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
