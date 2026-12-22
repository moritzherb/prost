import { Die, fill } from '../components/Dice';
import { t } from '../i18n';
import { isNative } from '../lib/native';
import { navigate, paths } from '../lib/router';
import { COSMETICS } from '../premium/cosmetics';
import { grants } from '../premium/entitlements';
import { openPaywall } from '../premium/paywallStore';
import { useEntitlements } from '../premium/store';
import { HubPage, HubRow, HubSection } from './HubPage';

/**
 * #/hub/store: what this player owns, and the way to the shop. The products and their prices are
 * the store's (App Store / Google Play through the paywall sheet); nothing here is priced by the app.
 */
export default function Store() {
  const owned = useEntitlements();
  const premium = owned.has('premium');
  const items = [...owned].filter((e) => e.startsWith('item:'));
  const looks = COSMETICS.filter((c) => c.requires?.startsWith('item:') && grants(owned, c.requires));
  return (
    <HubPage title={t('Store')} lead={t('Premium, No Ads, season passes and packs. Prices come from the App Store or Google Play.')}>
      <HubSection title={t('Yours')}>
        <HubRow icon="crown" label={t('prost Premium')} hint={premium ? t('Active') : t('Not active')} />
        <HubRow icon="ban" label={t('No Ads')} hint={premium ? t('Included in Premium') : owned.has('no_ads') ? t('Active') : t('Not active')} />
        <HubRow icon={<Die />} label={t('Wallet')} hint={t('Your balance and history')} onClick={() => navigate(paths.hub('coins'), paths.hub('store'))} />
        <HubRow icon="pack" label={t('Prost Shop')} hint={fill(t('Looks for your {dice}'), { dice: <Die /> })} onClick={() => navigate(paths.hub('shop'), paths.hub('store'))} />
        <HubRow icon="gift" label={t('Packs and rewards')} hint={looks.length ? t('{n} looks unlocked', { n: looks.length }) : items.length ? t('{n} packs', { n: items.length }) : t('None yet')} onClick={() => navigate(paths.hub('collection'), paths.hub('store'))} />
      </HubSection>
      <HubSection title={t('Shop')} note={isNative ? undefined : t('Purchases are made in the prost app from the App Store or Google Play.')}>
        <HubRow icon="cart" label={t('See what’s on offer')} hint={t('Premium, No Ads, season passes and packs, with Restore purchases')} onClick={() => openPaywall()} />
      </HubSection>
    </HubPage>
  );
}
