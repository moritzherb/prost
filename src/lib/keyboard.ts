/*
 * The on-screen keyboard (a text field has the focus). The page keeps the height it had before the
 * keyboard came: nothing is re-laid out, so nothing above the field moves. The keyboard covers the
 * bottom of the screen and the phone brings the field into view itself (iOS pans the page, Android's
 * app shrinks the WebView and scrolls). The page's height is frozen in lib/appHeight.ts, and the
 * screens take it from --app-h. Sheets stand in the part the keyboard leaves (components/Sheet.tsx).
 *
 * `html.kb-open` changes no size: it keeps room above the bottom of the screen when the browser
 * scrolls to the field, so a button row stuck to the bottom never covers the field.
 */
export const isField = (el: Element | null) =>
  (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'file', 'color'].includes(el.type)) ||
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLElement && el.isContentEditable);

export function watchKeyboard() {
  const root = document.documentElement;
  document.addEventListener('focusin', (e) => {
    if (isField(e.target as Element)) root.classList.add('kb-open');
  });
  document.addEventListener('focusout', () => {
    // Moving to the next field keeps it: decide once the focus has landed.
    window.setTimeout(() => {
      if (!isField(document.activeElement)) root.classList.remove('kb-open');
    }, 60);
  });
}
