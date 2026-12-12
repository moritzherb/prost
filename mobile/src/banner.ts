/** The home screen (the dock with the apps) never carries the banner; the other menus still do. */
export const isHomeRoute = (route: string) => (route.split('?')[0] || '/') === '/';

/** Is the banner under the page shown? Not in a game, not on the home screen, not for Premium / No Ads. */
export function bannerShown(s: { ready: boolean; on: boolean; playing: boolean; home: boolean; noAds: boolean }) {
  return s.ready && s.on && !s.playing && !s.home && !s.noAds;
}
