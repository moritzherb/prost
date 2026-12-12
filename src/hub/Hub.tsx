import { navigate, paths } from '../lib/router';
import Profile from '../screens/Profile';
import AchievementsPage from './Achievements';
import { isHubPath } from './areas';
import CollectionArea from './CollectionArea';
import Discover from './Discover';
import FriendsArea from './FriendsArea';
import GameNights from './GameNightsView';
import HubOverlay from './HubOverlay';
import SeasonPass from './SeasonPass';
import Store from './Store';

/**
 * The prost Hub (spec §7): five areas, each an app of its own with its icon, as on the home screen. Its start
 * page is a layer over the home screen (HubOverlay), so the app pairs it with Home.
 * `area`: the one open (#/hub/<area>); an unknown one shows the Hub itself. `still`: no fly-out (coming back from an area).
 */
export default function Hub({ area, still }: { area?: string; still?: boolean }) {
  if (isHubPath(area)) {
    switch (area) {
      case 'discover':
        return <Discover />;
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
        return <SeasonPass />;
      case 'store':
        return <Store />;
    }
  }
  return <HubOverlay still={still} />;
}
