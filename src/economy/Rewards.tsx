import { lazy, Suspense, useEffect, useState } from 'react';
import { useRoute } from '../lib/router';
import { onDelivered } from '../progress/sessions';
import { fetchWaiting, type Waiting } from './ads';

// Loaded when there is something to collect: only this check is in the start-up script.
const RewardPanel = lazy(() => import('./RewardPanel'));

/** Home's own way in first (lib/intro.ts), then the panel. */
const SETTLE_MS = 600;

/**
 * Opens the reward panel whenever the home screen shows and the server holds rewards this player has
 * not collected: back from a game, a finish that got through late, the connection back, a new start.
 */
export default function Rewards() {
  const home = useRoute().segments.length === 0;
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [again, setAgain] = useState(0);

  useEffect(() => {
    const ask = () => setAgain((n) => n + 1);
    const off = onDelivered(ask);
    window.addEventListener('online', ask);
    return () => {
      off();
      window.removeEventListener('online', ask);
    };
  }, []);

  useEffect(() => {
    if (!home) return setWaiting(null);
    let live = true;
    let timer = 0;
    // Never over the start-up screen or another sheet: asks once those have gone, so the list is fresh.
    const ask = () => {
      if (document.getElementById('boot') || document.documentElement.classList.contains('sheet-open')) timer = window.setTimeout(ask, 300);
      // Offline or a server without them: asked again next time, nothing to say here.
      else fetchWaiting().then((w) => live && w?.rewards.length && setWaiting((open) => open ?? w), () => {});
    };
    timer = window.setTimeout(ask, SETTLE_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [home, again]);

  if (!waiting) return null;
  return (
    <Suspense fallback={null}>
      <RewardPanel waiting={waiting} onGone={() => setWaiting(null)} />
    </Suspense>
  );
}
