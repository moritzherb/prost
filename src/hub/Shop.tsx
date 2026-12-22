import { useCallback, useEffect, useState } from 'react';
import BigButton from '../components/BigButton';
import Dice, { Die, fill } from '../components/Dice';
import Sheet from '../components/Sheet';
import { Skeleton, SkeletonGroup } from '../components/Skeleton';
import CoinsAd from '../economy/CoinsAd';
import { fetchCoins } from '../economy/coins';
import { buyItem, fetchCatalog, type Catalog, type ShopItem } from '../economy/shop';
import { captchaProblem } from '../components/CloudBits';
import { t, tx } from '../i18n';
import { navigate, paths } from '../lib/router';
import { CloudError, cloudOn } from '../net/cloud';
import { lookPreview } from '../premium/Collection';
import { COSMETICS, owns, selectCosmetic, selectedCosmetic, type Cosmetic } from '../premium/cosmetics';
import { useEntitlements } from '../premium/store';
import { HubPage, HubSection } from './HubPage';

/** The shop's categories in the order shown, with the approved price categories' names. */
export const SHOP_CATEGORIES: { id: string; name: string }[] = [
  { id: 'card_back', name: tx('Card backs') },
  { id: 'card_collection', name: tx('Card collections') },
  { id: 'table_theme', name: tx('Table designs') },
  { id: 'board_theme', name: tx('Board designs') },
  { id: 'full_theme', name: tx('Full themes') },
  { id: 'frame', name: tx('Profile frames') },
  { id: 'avatar', name: tx('Avatars') },
  { id: 'background', name: tx('Backgrounds') },
  { id: 'pack_small', name: tx('Small packs') },
  { id: 'pack_standard', name: tx('Packs') },
  { id: 'pack_large', name: tx('Large packs') },
];

export interface Offer extends ShopItem {
  look: Cosmetic;
}

/** The server's items this version of the app can show (a look with requires shop_item:<id>), by category. */
export function offers(catalog: Catalog): { id: string; name: string; offers: Offer[] }[] {
  const all = catalog.items.flatMap((i) => {
    const look = COSMETICS.find((c) => c.requires === `shop_item:${i.id}`);
    return look ? [{ ...i, look }] : [];
  });
  return SHOP_CATEGORIES.map((c) => ({ ...c, offers: all.filter((o) => o.category === c.id) })).filter((c) => c.offers.length);
}

/** #/hub/shop: looks for the game's currency. Prices and ownership are the server's; Premium does not include them. */
export default function ShopPage() {
  const owned = useEntitlements();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<Offer | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [, setPicks] = useState(0);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [c, w] = await Promise.all([fetchCatalog(), fetchCoins()]);
      setCatalog(c);
      setBalance(w.balance);
    } catch (e) {
      setError(captchaProblem(e) ?? t('That didn’t work. Try again.'));
    }
  }, []);
  useEffect(() => {
    if (cloudOn) void load();
  }, [load]);

  const use = (o: Offer) => selectCosmetic(o.look.category, o.look.id, owned) && setPicks((n) => n + 1);

  const buy = async (o: Offer) => {
    setBusy(true);
    setNotice(null);
    try {
      const r = await buyItem(o.id);
      setBalance(r.balance);
      setNotice({ ok: true, text: t('{name} is yours. Use it here or in Collection & Studio.', { name: t(o.look.name) }) });
      setPick(null);
    } catch (e) {
      const kind = e instanceof CloudError ? e.kind : 'failed';
      setNotice({
        ok: false,
        text:
          kind === 'coins'
            ? t('Your balance isn’t enough for this one yet.')
            : kind === 'not-found'
              ? t('This look isn’t for sale any more.')
              : kind === 'offline'
                ? t('You’re offline. Nothing was charged.')
                : t('That didn’t work. Nothing was charged. Try again.'),
      });
      if (kind === 'coins' || kind === 'not-found') void load();
    }
    setBusy(false);
  };

  const groups = catalog ? offers(catalog) : [];
  return (
    <HubPage title={t('Prost Shop')} lead={fill(t('Looks for your {dice}. Only the look changes, never the game. Premium doesn’t include shop looks.'), { dice: <Die /> })}>
      {!cloudOn && <p className="lead">{t('The shop needs the prost server, which this copy of the app isn’t connected to.')}</p>}
      {cloudOn && error && (
        <>
          <p className="notice bad">{error}</p>
          <BigButton variant="light" onClick={() => void load()}>
            {t('Try again')}
          </BigButton>
        </>
      )}
      {cloudOn && !catalog && !error && (
        <SkeletonGroup>
          <Skeleton height="56px" />
          <Skeleton height="160px" />
        </SkeletonGroup>
      )}
      {catalog && balance !== null && (
        <>
          <button type="button" className="hub-card shop-wallet" onClick={() => navigate(paths.hub('coins'), paths.hub('shop'))}>
            <Dice n={balance} size="large" />
          </button>
          {notice && (
            <p className={`notice ${notice.ok ? 'good' : 'bad'}`} role="status">
              {notice.text}
            </p>
          )}
          <CoinsAd onBalance={setBalance} />
          {!groups.length && <p className="lead">{t('No looks for sale yet. New ones come with updates; your balance waits for them.')}</p>}
          {groups.map((g) => (
            <HubSection key={g.id} title={t(g.name)}>
              <div className="shop-grid">
                {g.offers.map((o) => {
                  const mine = owns(o.look, owned);
                  const inUse = mine && selectedCosmetic(o.look.category, owned) === o.look.id;
                  return (
                    <div key={o.id} className={`shop-tile${mine ? ' owned' : ''}`}>
                      <span className="shop-preview">{lookPreview(o.look)}</span>
                      <span className="shop-name">{t(o.look.name)}</span>
                      {mine ? (
                        <button type="button" className="shop-action" disabled={inUse} onClick={() => use(o)}>
                          {inUse ? t('In use') : t('Use')}
                        </button>
                      ) : (
                        <button type="button" className="shop-action buy" onClick={() => (setNotice(null), setPick(o))}>
                          <Dice n={o.price} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </HubSection>
          ))}
        </>
      )}
      <Sheet open={!!pick} onClose={() => !busy && setPick(null)} title={pick ? t(pick.look.name) : ''} closeLabel={t('Cancel')}>
        {pick && balance !== null && (
          <div className="shop-confirm">
            <span className="shop-preview big">{lookPreview(pick.look)}</span>
            <p className="lead">{fill(t('Buy this look for {price}?'), { price: <Dice n={pick.price} /> })}</p>
            <p className="fine-print">
              {balance >= pick.price
                ? fill(t('You have {have}; {left} left after.'), { have: <Dice n={balance} />, left: <Dice n={balance - pick.price} /> })
                : fill(t('You have {have}; {need} more needed.'), { have: <Dice n={balance} />, need: <Dice n={pick.price - balance} /> })}
            </p>
            {notice && !notice.ok && <p className="notice bad">{notice.text}</p>}
            <BigButton busy={busy} disabled={balance < pick.price} onClick={() => void buy(pick)}>
              {fill(t('Buy for {price}'), { price: <Dice n={pick.price} /> })}
            </BigButton>
          </div>
        )}
      </Sheet>
    </HubPage>
  );
}
