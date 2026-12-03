import { useEffect, useState, type RefObject } from 'react';

/**
 * Whether a game screen is being played, as opposed to a setup, round or end screen (where a clean
 * table changes nothing). A game can say so itself (`usePlaying`, `said`); the rest are told by their
 * screen: those screens end in the big main button (.sticky-action), the playing ones don't.
 */
export function usePlayingScreen(ref: RefObject<HTMLElement | null>, said: boolean | null) {
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const look = () => setSeen(!el.querySelector('.sticky-action'));
    look();
    const watch = new MutationObserver(look);
    watch.observe(el, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [ref]);
  return said ?? seen;
}
