import { useEffect, useState, type ReactNode } from 'react';
import AppDie from '../components/AppDie';
import Dice, { Die, fill } from '../components/Dice';
import Sheet from '../components/Sheet';
import { adsHere, fetchCoinOffer } from '../economy/ads';
import CoinsAd from '../economy/CoinsAd';
import { fetchCoins } from '../economy/coins';
import { buyPack, fetchPacks, lastPacks, type Pack } from '../economy/packs';
import { t } from '../i18n';
import { isNative } from '../lib/native';
import { navigate, paths } from '../lib/router';
import { cloudOn } from '../net/cloud';
import { ShopCard } from './ShopCard';

/** Dice in tidy rows, one more for each bigger package. */
const Pile = ({ size }: { size: number }) => (
  <span className={`dice-pile${size === 5 ? ' three' : ''}`}>
    {Array.from({ length: size }, (_, i) => (
      <AppDie key={i} size={30} />
    ))}
  </span>
);

/** Coin packages: the server's amount, the store's price. Nothing shows outside the store app. */
export function Packs({ packs, busy, onBuy }: { packs: Pack[]; busy: string | null; onBuy: (p: Pack) => void }) {
  if (!packs.length) return null;
  return (
    <>
      <div className="shop-shelf two">
        {packs.map((p, i) => (
          <ShopCard
            key={p.product}
            name={<Dice n={p.coins} />}
            art={<Pile size={Math.min(i, 3) + 2} />}
            foot={busy === p.product ? <small>{t('Waiting for the store…')}</small> : p.price}
            onClick={busy ? undefined : () => onBuy(p)}
          />
        ))}
      </div>
      <p className="fine-print">
        {t('Payment goes through your App Store or Google Play account. What you buy never turns into XP. You can ask Apple or Google for a refund under their refund policies; if they grant it, what is still unspent from that purchase is taken back.')}
      </p>
    </>
  );
}

/** The wallet, a container over the Store: the balance, an ad for Dice and Dice for money. `balance` is null while the server hasn't said. */
export default function Wallet({ open, onClose, balance, onBalance }: { open: boolean; onClose: () => void; balance: number | null; onBalance: (n: number) => void }) {
  // null: the store hasn't answered yet.
  const [packs, setPacks] = useState<Pack[] | null>(() => lastPacks.get() ?? null);
  const [buying, setBuying] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: ReactNode } | null>(null);

  // Asked with the Store's page, so what the wallet offers is there when it opens; again at each opening.
  useEffect(() => {
    if (open) setNotice(null);
    if (!cloudOn || (!open && packs)) return;
    void fetchPacks().then(setPacks, () => setPacks((p) => p ?? []));
    if (!open && adsHere()) void fetchCoinOffer().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const buy = async (pack: Pack) => {
    let before = balance;
    setBuying(pack.product);
    setNotice(null);
    const result = await buyPack(pack.product);
    if (result === 'cancelled') setNotice({ ok: false, text: t('Purchase cancelled. Nothing was charged.') });
    else if (result === 'pending') setNotice({ ok: false, text: t('The store still has to approve this purchase. It is added to your balance once it does.') });
    else if (result !== 'ok') setNotice({ ok: false, text: t('The purchase didn’t go through. Check your connection and try again.') });
    else {
      // The server pays once RevenueCat has the purchase (its webhook, or the sync the app asks for).
      let arrived = false;
      for (let i = 0; i < 15 && !arrived; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const c = await fetchCoins().catch(() => null);
        if (!c) continue;
        onBalance(c.balance);
        arrived = before !== null && c.balance > before;
        before ??= c.balance;
      }
      setNotice(
        arrived
          ? { ok: true, text: fill(t('{amount} added.'), { amount: <Dice n={pack.coins} sign /> }) }
          : { ok: true, text: t('Bought. It shows up here as soon as the store confirms the purchase.') },
      );
    }
    setBuying(null);
  };

  return (
    <Sheet open={open} onClose={onClose} title={t('Wallet')} closeLabel={t('Close')}>
      <div className="wallet">
        <p className="wallet-balance">{balance === null ? <Die /> : <Dice n={balance} size="large" />}</p>
        {!cloudOn && <p className="notice">{t('The wallet needs the prost server, which this copy of the app isn’t connected to.')}</p>}
        <CoinsAd onBalance={onBalance} />
        {isNative && <h3 className="section-title">{fill(t('Buy {dice}'), { dice: <Die /> })}</h3>}
        {notice && (
          <p className={`notice ${notice.ok ? 'good' : 'bad'}`} role="status">
            {notice.text}
          </p>
        )}
        <Packs packs={packs ?? []} busy={buying} onBuy={(p) => void buy(p)} />
        {!packs?.length && <p className="fine-print">{!isNative ? t('Purchases are made in the prost app from the App Store or Google Play.') : packs || !cloudOn ? t('Not available yet.') : t('Asking the store…')}</p>}
        <button type="button" className="text-btn" onClick={() => navigate(paths.hub('coins'), paths.hub('store'))}>
          {t('History and how to earn')}
        </button>
      </div>
    </Sheet>
  );
}
