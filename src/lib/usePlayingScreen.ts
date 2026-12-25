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

/**
 * Whether the page is taller than the window, so it scrolls. A game screen's bar and main button are
 * only sticky then (global.css): on iPhones a sticky part is placed by the scrolling, and a page that
 * changed height without being scrolled could leave it drawn nowhere, its room empty (the X gone).
 */
export function usePageScrolls(ref: RefObject<HTMLElement | null>) {
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const look = () => {
      // Someone writes: the page scrolls inside itself for that long (lib/keyboard.ts).
      if (document.documentElement.classList.contains('kb-open')) return;
      const page = document.scrollingElement ?? document.documentElement;
      setScrolls(page.scrollHeight > window.innerHeight + 1);
    };
    look();
    const watch = new ResizeObserver(look);
    watch.observe(el);
    // The writing is over: the next screen may have come, and its height changed, while nobody looked.
    const written = new MutationObserver(look);
    written.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', look);
    return () => {
      watch.disconnect();
      written.disconnect();
      window.removeEventListener('resize', look);
    };
  }, [ref]);
  return scrolls;
}

/** A setup or an end screen may be scrolled down: the screen that follows it starts at its top. */
export function useStartAtTop(setup: boolean, ended: boolean) {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [setup, ended]);
}
