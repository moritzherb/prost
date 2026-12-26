import { systemLang } from './i18n';
import { Fragment, useEffect, useRef } from 'react';
import { findGame } from './games/registry';
import { CATEGORIES, type CategoryId } from './games/types';
import { keepHomeStill, useRoute } from './lib/router';
import CheersToast from './components/CheersToast';
import Rewards from './economy/Rewards';
import UncountedToast from './components/UncountedToast';
import Paywall from './premium/Paywall';
import ErrorBoundary from './components/ErrorBoundary';
import RoomGameRedirect from './components/RoomGameRedirect';
import ShotOClock from './shot/ShotOClock';
import AgeGate from './screens/AgeGate';
import GameDetail from './screens/GameDetail';
import { isHubPath } from './hub/areas';
import Hub from './hub/Hub';
import Home from './screens/Home';
import Library from './screens/Library';
import OnlinePlay from './screens/OnlinePlay';
import Play from './screens/Play';
import Players from './screens/Players';
import Profile from './screens/Profile';
import Room from './screens/Room';
import Settings from './screens/Settings';
import { watchMerge } from './net/account';
import { useApp } from './state/AppState';

function Screen() {
  const { segments, query } = useRoute();
  const [first, second] = segments;
  // Back from one of the Hub's areas the Hub is simply there: its tiles don't fly out again.
  const last = useRef<string[]>([]);
  const fromArea = last.current[0] === 'hub' && isHubPath(last.current[1]);
  useEffect(() => {
    last.current = segments;
  });

  switch (first) {
    case 'games': {
      const game = findGame(second);
      if (game) return <GameDetail game={game} />;
      const cat = query.get('cat');
      return <Library category={CATEGORIES.some((c) => c.id === cat) ? (cat as CategoryId) : null} />;
    }
    case 'play': {
      const game = findGame(second);
      return game ? <Play key={game.id} game={game} /> : <Home />;
    }
    case 'online': {
      const game = findGame(second);
      return game?.online ? <OnlinePlay key={game.id} game={game} /> : <Home />;
    }
    case 'players':
      return <Players next={query.get('next')} />;
    case 'settings':
      return <Settings page={second} />;
    case 'profile':
      return <Profile />;
    case 'hub':
      // The Hub's start page is a layer over the home screen, which stays where it was (same place in the tree as below).
      if (isHubPath(second)) return <Hub key={second} area={second} />;
      if (fromArea) keepHomeStill(); // (home behind the Hub stays dead still)
      return <><Home /><Hub key="" area={second} still={fromArea} /></>;
    case 'room':
      return <Room joinCode={null} />;
    case 'join':
      return <Room key={second} joinCode={second ?? null} />;
    default:
      return <><Home /></>;
  }
}

export default function App() {
  const { ageConfirmed, confirmAge } = useApp();
  useEffect(watchMerge, []);
  // Switching the language re-mounts the screens so every text is rendered again.
  return (
    <Fragment key={systemLang()}>
      <ErrorBoundary>{ageConfirmed ? <Screen /> : <AgeGate onConfirm={confirmAge} />}</ErrorBoundary>
      <CheersToast />
      <UncountedToast />
      <ErrorBoundary>
        <Paywall />
      </ErrorBoundary>
      <RoomGameRedirect />
      {ageConfirmed && (
        <ErrorBoundary>
          <ShotOClock />
        </ErrorBoundary>
      )}
      {ageConfirmed && (
        <ErrorBoundary>
          <Rewards />
        </ErrorBoundary>
      )}
    </Fragment>
  );
}
