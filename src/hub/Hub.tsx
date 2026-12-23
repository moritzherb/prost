import { lazy, Suspense } from 'react';
import { findGame } from '../games/registry';
import { t } from '../i18n';
import { navigate, paths } from '../lib/router';
import Profile from '../screens/Profile';
import AchievementsPage from './Achievements';
import { isHubPath } from './areas';
import CollectionArea from './CollectionArea';
import FriendsArea from './FriendsArea';
import GameNights from './GameNightsView';
import HubOverlay from './HubOverlay';
import { HubPage } from './HubPage';
import { loadCoins } from './loadCoins';
import { loadPass } from './loadPass';
import { loadShop } from './loadShop';

const SeasonPass = lazy(loadPass);
const CoinsPage = lazy(loadCoins);
const ShopPage = lazy(loadShop);

/**
 * The prost Hub (spec §7): five areas, each an app of its own with its icon, as on the home screen. Its start
 * page is a layer over the home screen (HubOverlay), so the app pairs it with Home.
 * `area`: the one open (#/hub/<area>); an unknown one shows the Hub itself. `still`: no fly-out (coming back from an area).
 */
export default function Hub({ area, still }: { area?: string; still?: boolean }) {
  if (isHubPath(area)) {
    switch (area) {
      case 'profile':
        return <Profile onBack={() => navigate(paths.hub())} />;
      case 'friends':
        return <FriendsArea />;
      case 'game-nights':
        return <GameNights />;
      case 'collection':
        return <CollectionArea />;
      case 'achievements':
        return <AchievementsPage />;
      case 'pass':
        return (
          <Suspense
            fallback={
              <HubPage title={t('Season Pass')}>
                <div className="pass-panel-loading" aria-busy="true" />
              </HubPage>
            }
          >
            <SeasonPass />
          </Suspense>
        );
      case 'coins':
        return (
          <Suspense fallback={<HubPage title={t('Wallet')}>{null}</HubPage>}>
            <CoinsPage nameOf={(id) => findGame(id)?.name} />
          </Suspense>
        );
      case 'store':
      case 'shop':
      case 'discover':
        return (
          <Suspense fallback={<main className="screen shop" aria-busy="true" />}>
            <ShopPage />
          </Suspense>
        );
    }
  }
  return <HubOverlay still={still} />;
}
