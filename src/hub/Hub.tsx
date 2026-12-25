import { Suspense, useEffect } from 'react';
import { fetchCoins, lastCoins } from '../economy/coins';
import { fetchCatalog } from '../economy/shop';
import { lazyGame, loadAhead } from '../games/lazy';
import { findGame } from '../games/registry';
import { t } from '../i18n';
import { backTo, navigate, paths } from '../lib/router';
import { cloudOn, keptUser } from '../net/cloud';
import { fetchFriends, lastFriends } from '../net/social';
import { fetchSeason } from '../progress/season';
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

// Loaded ahead (below) they show in their first frame. React's own lazy() always starts with the
// empty page and holds it for 0.3 s, also in the store app, where nothing has to be fetched.
const SeasonPass = lazyGame(loadPass);
const CoinsPage = lazyGame(loadCoins);
const ShopPage = lazyGame(loadShop);

/** What the Store, its pages and Friends need, fetched while the Hub is looked at. Never makes a user for it. */
function useAhead() {
  useEffect(() => {
    void loadAhead(ShopPage, CoinsPage, SeasonPass);
    if (cloudOn && keptUser() && !lastCoins.get()) for (const ask of [fetchCoins, fetchCatalog, fetchSeason]) ask().catch(() => undefined);
    if (cloudOn && keptUser()?.is_anonymous === false && !lastFriends.get()) fetchFriends().catch(() => undefined);
  }, []);
}

/**
 * The prost Hub (spec §7): five areas, each an app of its own with its icon, as on the home screen. Its start
 * page is a layer over the home screen (HubOverlay), so the app pairs it with Home.
 * `area`: the one open (#/hub/<area>); an unknown one shows the Hub itself. `still`: no fly-out (coming back from an area).
 */
export default function Hub({ area, still }: { area?: string; still?: boolean }) {
  useAhead();
  if (isHubPath(area)) {
    switch (area) {
      case 'profile':
        return <Profile onBack={() => navigate(backTo(paths.hub()))} />;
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
