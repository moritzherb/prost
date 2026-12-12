/** The home screen (the dock with the apps) never carries the banner; the other menus still do. */
export const isHomeRoute = (route: string) => (route.split('?')[0] || '/') === '/';

/**
 * Is the banner under the page shown? Not in a game, not on the home screen, not for Premium / No Ads,
 * and not before the page has said which screen it shows (`route` null: else home could flash a banner
 * at start-up, when the ads are ready before the first screen message).
 */
export function bannerShown(s: { ready: boolean; on: boolean; playing: boolean; route: string | null; noAds: boolean }) {
  return s.ready && s.on && !s.playing && !s.noAds && s.route !== null && !isHomeRoute(s.route);
}
