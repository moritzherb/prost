import { isField } from './keyboard';

/*
 * The app window's height, for the CSS as --app-h (see global.css). Every full-height screen takes
 * it. On an iPhone home screen 100vh/100dvh don't match the window: under the old translucent status
 * bar they came up short by the bar, under the default one they take the bar in and every screen
 * would scroll by that much. The window's inner height is right either way.
 *
 * While a text field has the focus the height stays as it was: the keyboard making the window smaller
 * (Android's app shrinks the WebView) mustn't re-lay out the page under the finger.
 */
export function watchAppHeight() {
  const root = document.documentElement;
  let width = 0;
  let height = 0;
  // When a text field last had the focus: the keyboard can still be closing a moment after it lost it.
  let typed = 0;
  const measure = () => {
    if (window.innerHeight < 200) return;
    const typing = isField(document.activeElement) || Date.now() - typed < 1500;
    // The keyboard (the same width, less height while typing) isn't the window getting smaller.
    if (typing && window.innerWidth === width && window.innerHeight < height) return;
    width = window.innerWidth;
    height = window.innerHeight;
    root.style.setProperty('--app-h', `${height}px`);
  };
  measure();
  window.addEventListener('resize', measure);
  window.addEventListener('pageshow', measure);
  document.addEventListener('focusout', (e) => {
    if (isField(e.target as Element)) typed = Date.now();
  });
}
