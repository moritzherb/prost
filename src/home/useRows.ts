import { useLayoutEffect, useState, type RefObject } from 'react';

/** The least room between two rows of icons on the next pages (px). */
const TIGHT = 20;

/**
 * The rows of a page without widgets, and the room between them: as far apart as on the first page
 * (`gap`), a little closer when that brings in one row more (it was left out for a few pixels, and
 * the page ended in an empty row).
 */
export function pitchFor(room: number, icon: number, gap: number) {
  const rows = Math.max(1, Math.floor((room + Math.min(gap, TIGHT)) / (icon + Math.min(gap, TIGHT))));
  return { rows, gap: rows > 1 ? Math.min(gap, Math.floor((room - rows * icon) / (rows - 1))) : gap };
}

/**
 * How many rows of icons fit in a grid that takes the free height (flex: 1): as many as there is
 * room for, between `min` and `max`. Nothing on the home screen scrolls; a short phone shows a row less.
 */
export function useRows(grid: RefObject<HTMLElement | null>, min: number, max: number) {
  const [rows, setRows] = useState(max);
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const fit = () => {
      const app = el.querySelector<HTMLElement>('.app');
      if (!app) return;
      const gap = parseFloat(getComputedStyle(el).rowGap) || 0;
      const n = Math.floor((el.clientHeight + gap) / (app.offsetHeight + gap));
      setRows(Math.max(min, Math.min(max, n)));
    };
    fit();
    // The grid itself, not the window: an iPhone tells the page its edges only after the start, without a resize.
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [grid, min, max]);
  return rows;
}
