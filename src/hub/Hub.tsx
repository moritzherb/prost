import Glyph from '../components/Glyph';
import TopBar from '../components/TopBar';
import { AppButton } from '../home/AppIcon';
import { t } from '../i18n';
import { navigate, paths } from '../lib/router';
import Profile from '../screens/Profile';
import AchievementsPage from './Achievements';
import { HUB_AREAS, isHubPath } from './areas';
import CollectionArea from './CollectionArea';
import Discover from './Discover';
import FriendsArea from './FriendsArea';
import GameNights from './GameNights';
import SeasonPass from './SeasonPass';
import Store from './Store';

/**
 * The prost! Hub (spec §7): five areas, each an app of its own with its icon, as on the home screen.
 * `area`: the one open (#/hub/<area>); an unknown one shows the Hub itself.
 */
export default function Hub({ area }: { area?: string }) {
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
  return (
    <main className="screen hub-home">
      <div className="screen-head">
        <TopBar onBack={() => navigate(paths.home)} />
        <h1 className="large-title">{t('prost! Hub')}</h1>
      </div>
      <p className="lead">{t('Your profile, your friends, game nights and everything you’ve collected.')}</p>
      <nav className="hub-grid" aria-label={t('prost! Hub')}>
        {HUB_AREAS.map((a) => (
          <AppButton key={a.id} label={t(a.name)} color={a.color} glyph={<Glyph name={a.glyph} />} onOpen={() => navigate(paths.hub(a.id))} />
        ))}
      </nav>
    </main>
  );
}
