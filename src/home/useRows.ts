import { useLayoutEffect, useState, type RefObject } from 'react';

/** The least room between two rows of apps (px; Android's .la-grid has it as its row-gap). */
const TIGHT = 16;

/**
 * The grid of a home page, by the phone's size: as many rows of apps (each `cell` px high) as there
 * is room for, and what is left shared between them. So a bigger phone has more rows, not only
 * wider gaps, and nothing is cut off on a small one.
 */
export function gridFor(room: number, cell: number) {
  const rows = Math.max(1, Math.floor((room + TIGHT) / (cell + TIGHT)));
  return { rows, gap: rows > 1 ? Math.floor((room - rows * cell) / (rows - 1)) : TIGHT };
}

/** What fitted last: home coming back is right from its first frame on (measured only then, it was laid out
 *  twice, and a row that came with the second had no part in the zoom back home, lib/intro.ts). */
let last = { rows: 6, gap: TIGHT, cell: 80 };

const ownHeight = (grid: HTMLElement) => grid.clientHeight;

/** The grid that fits the grid's own height, or `room(grid)`, measured on the apps in it. Nothing on the home screen scrolls. */
export function useRows(grid: RefObject<HTMLElement | null>, room = ownHeight) {
  const [fit, setFit] = useState(last);
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const measure = () => {
      // (Not one in an album; a page of widgets only: as high as they were.)
      const app = [...el.querySelectorAll<HTMLElement>('.app')].find((a) => !a.closest('.os-widget'));
      const cell = app ? app.offsetHeight : last.cell;
      if (cell) setFit((last = { ...gridFor(room(el), cell), cell }));
    };
    measure();
    // The grid itself, not the window: an iPhone tells the page its edges only after the start, without a resize.
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [grid, room]);
  return fit;
}
