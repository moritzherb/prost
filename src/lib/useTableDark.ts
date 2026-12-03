import { useEffect } from 'react';
import { setTheme, tintTop } from './themeColor';

/**
 * A picked table is dark: while it covers the screen the page is in the dark theme, so text,
 * containers, lines and choices of every look (not just the default) read on it. Back to what was
 * chosen in Settings when the table is dropped or the game closes.
 */
export function useTableDark(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    const before = (root.dataset.theme as 'light' | 'dark' | undefined) ?? null;
    let applied = false;
    // The strip under the phone's clock takes the table's top colour, so the table runs to the very top.
    let release: (() => void) | null = null;
    const sync = () => {
      const want = 'table' in root.dataset;
      if (want && !applied) {
        applied = true;
        setTheme('dark');
        const top = getComputedStyle(root).getPropertyValue('--table-top').trim();
        if (top) release = tintTop(top);
      } else if (!want && applied) {
        applied = false;
        release?.();
        release = null;
        setTheme(before);
      }
    };
    const watch = new MutationObserver(sync);
    watch.observe(root, { attributes: true, attributeFilter: ['data-table'] });
    sync();
    return () => {
      watch.disconnect();
      release?.();
      if (applied) setTheme(before);
    };
  }, [on]);
}
