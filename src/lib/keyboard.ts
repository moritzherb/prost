/*
 * The on-screen keyboard (a text field has the focus). On iPhones the page stays as tall as before,
 * the keyboard covers part of it and the picture is panned over it: every container could be dragged
 * around, the whole screen scrolled, nothing stayed put. While a field has the focus the page here
 * takes only the height the keyboard leaves (like Android does): the page can't be panned, and
 * what doesn't fit scrolls inside it. The scroll position comes back when the keyboard goes.
 */
const isField = (el: Element | null) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable);

export function watchKeyboard() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  const body = document.body;
  let open = false;
  let saved = 0;

  const fit = () => {
    root.style.setProperty('--kb-h', `${Math.round(vv.height)}px`);
    // Whatever panning the browser did to show the field: back.
    if (vv.offsetTop > 0) window.scrollTo(0, 0);
  };

  const lock = () => {
    if (open) return fit();
    open = true;
    saved = window.scrollY;
    root.classList.add('kb-open');
    fit();
    body.scrollTop = saved;
  };

  const unlock = () => {
    if (!open) return;
    open = false;
    root.classList.remove('kb-open');
    root.style.removeProperty('--kb-h');
    window.scrollTo(0, body.scrollTop || saved);
  };

  document.addEventListener('focusin', (e) => {
    if (isField(e.target as Element)) lock();
  });
  document.addEventListener('focusout', () => {
    // Moving to the next field keeps it locked: decide once the focus has landed.
    window.setTimeout(() => {
      if (!isField(document.activeElement)) unlock();
    }, 60);
  });
  vv.addEventListener('resize', () => open && fit());
  vv.addEventListener('scroll', () => open && fit());
}
