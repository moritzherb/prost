/*
 * The on-screen keyboard (a text field has the focus). The page keeps the height it had before the
 * keyboard came: nothing is re-laid out, so nothing above the field moves. The keyboard covers the
 * bottom of the screen and the phone brings the field into view itself (iOS pans the page, Android's
 * app shrinks the WebView and scrolls). The page's height is frozen in lib/appHeight.ts, and the
 * screens take it from --app-h. Sheets stand in the part the keyboard leaves (components/Sheet.tsx).
 *
 * `html.kb-open` changes no size: it keeps room above the bottom of the screen when the browser
 * scrolls to the field, so a button row stuck to the bottom never covers the field.
 *
 * A field inside `[data-still]` stands so high on its screen that the keyboard never covers it: while
 * it has the focus, nothing on that screen scrolls or moves, only the keyboard comes and goes.
 *
 * The app has no bar over the keyboard, so its own key is the only way to close it: every field has an
 * `enterKeyHint`, and Enter closes the keyboard unless the field does something of its own with it.
 */
export const isField = (el: Element | null) =>
  (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'file', 'color'].includes(el.type)) ||
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLElement && el.isContentEditable);

/** Enter in it sends its form (in a field of several lines it would only break the line). */
const sends = (el: HTMLInputElement | HTMLTextAreaElement) => !!el.form && el.tagName !== 'TEXTAREA';

/** Whether this key press closes the keyboard: Enter, where it doesn't send a form or do the field's own thing. */
export const closesKeyboard = (e: KeyboardEvent, el: HTMLInputElement | HTMLTextAreaElement) =>
  e.key === 'Enter' && !e.defaultPrevented && !e.isComposing && (!sends(el) || !el.value.trim());

const hold = (e: TouchEvent) => e.preventDefault();
const toTop = () => window.scrollTo(0, 0);

export function watchKeyboard() {
  const root = document.documentElement;
  const still = (on: boolean) => {
    const act = on ? 'addEventListener' : 'removeEventListener';
    // Only while such a field is open: a listener that may stop the scrolling slows it down everywhere.
    document[act]('touchmove', hold as EventListener, { passive: false } as AddEventListenerOptions);
    window.visualViewport?.[act]('scroll', toTop);
  };
  document.addEventListener('focusin', (e) => {
    const el = e.target as Element;
    if (isField(el)) root.classList.add('kb-open');
    still(isField(el) && !!el.closest('[data-still]'));
  });
  document.addEventListener('focusout', () => {
    // Moving to the next field keeps it: decide once the focus has landed.
    window.setTimeout(() => {
      if (isField(document.activeElement)) return;
      root.classList.remove('kb-open');
      still(false);
    }, 60);
  });
  document.addEventListener('keydown', (e) => {
    const el = e.target as HTMLInputElement;
    if (!isField(el) || !closesKeyboard(e, el)) return;
    // No line break in a field of several lines.
    if (!sends(el)) e.preventDefault();
    el.blur();
  });
}
