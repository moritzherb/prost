/*
 * Arrow keys in every radiogroup of the app (WAI-ARIA radio group pattern, focus part): Left/Up
 * and Right/Down move to the previous/next choice, wrapping round; Home/End to the first/last.
 * Disabled choices are skipped. Focus moves, nothing is picked: Space or Enter picks (a locked
 * choice opens the paywall then, never by just passing over it).
 */

const NEXT: Record<string, 1 | -1 | 'first' | 'last'> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: 'first', End: 'last' };

/** The choice to move to from `at` among `count` choices (disabled ones skipped), or null for any other key. */
export function radioTarget(count: number, at: number, key: string, disabled: (i: number) => boolean = () => false): number | null {
  const step = NEXT[key];
  if (step == null || count === 0) return null;
  const order = step === 'first' || step === 1 ? 1 : -1;
  let i = step === 'first' ? -1 : step === 'last' ? count : at;
  for (let n = 0; n < count; n++) {
    i = (i + order + count) % count;
    if (!disabled(i)) return i;
  }
  return null;
}

/** Listens once on the document: arrow keys move between the choices of the radiogroup in focus. */
export function installRadioKeys(doc: Document = document) {
  doc.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || !(e.target instanceof HTMLElement) || e.target.getAttribute('role') !== 'radio') return;
    const group = e.target.closest('[role="radiogroup"]');
    if (!group) return;
    const radios = [...group.querySelectorAll<HTMLElement>('[role="radio"]')].filter((r) => r.closest('[role="radiogroup"]') === group);
    const to = radioTarget(radios.length, radios.indexOf(e.target), e.key, (i) => radios[i].matches(':disabled, [aria-disabled="true"]'));
    if (to == null) return;
    e.preventDefault();
    radios[to].focus();
  });
}
