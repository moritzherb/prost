import { useEffect, useRef, type RefObject } from 'react';

/*
 * What lies over the screen (sheets, alerts, the search, an open category, the Season Pass panel…),
 * the last one opened on top. Escape and the phone's back button close that one only: with a key
 * listener of its own in each, one press closed every sheet that was open.
 */
interface Layer {
  close: () => void;
  box?: RefObject<HTMLElement | null>;
}
const open: Layer[] = [];

/** Closes what lies on top; false: nothing is open. */
export function closeTop(): boolean {
  const top = open.at(-1);
  top?.close();
  return !!top;
}

/** Tab goes round inside the dialog on top, not on to the page under it. */
function keepInside(e: KeyboardEvent, box: HTMLElement | null | undefined) {
  const all = [...(box?.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href], [tabindex="0"]') ?? [])].filter(
    (n) => !n.hasAttribute('disabled') && n.getAttribute('tabindex') !== '-1' && n.checkVisibility?.() !== false,
  );
  const to = e.shiftKey ? all.at(-1) : all[0];
  if (!to || (box!.contains(document.activeElement) && document.activeElement !== (e.shiftKey ? all[0] : all.at(-1)))) return;
  e.preventDefault();
  to.focus();
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') closeTop();
  if (e.key === 'Tab') keepInside(e, open.at(-1)?.box?.current);
}

/** While `on`: a layer that `close` closes. With `box` (a dialog), the focus moves into it, stays inside with Tab, and goes back after. */
export function useLayer(on: boolean, close: () => void, box?: RefObject<HTMLElement | null>) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!on) return;
    const layer: Layer = { close: () => latest.current(), box };
    if (!open.length) window.addEventListener('keydown', onKey);
    open.push(layer);
    let before: HTMLElement | null = null;
    const inside = box?.current;
    if (inside && !inside.contains(document.activeElement)) {
      before = document.activeElement as HTMLElement | null;
      inside.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); // not a text field: no keyboard popping up
    }
    return () => {
      open.splice(open.indexOf(layer), 1);
      if (!open.length) window.removeEventListener('keydown', onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, [on, box]);
}
