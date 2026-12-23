import hubLinks from './hubLinks.json';

/*
 * Links into the app (prost://…): from widgets, launcher shortcuts and anywhere else. Only the Hub
 * and its areas, and a room's join screen (what a staging build's QR codes hold) open; anything else
 * is ignored. The page checks the area again (hub/areas.ts) and shows the Hub itself for one it
 * doesn't know; joining a room still takes a tap there.
 */

/** The page route a link opens (#/hub, #/hub/<area>, #/join/<code>), or null. */
export function linkRoute(url: string | null | undefined): string | null {
  const room = /^prost:\/\/join\/([A-Za-z0-9]{4}(\.[A-Za-z0-9]{16})?)$/.exec(url ?? '');
  if (room) return `/join/${room[1]}`;
  const m = /^prost:\/\/hub\/?([a-z-]{1,24})?\/?$/.exec(url ?? '');
  if (!m) return null;
  return m[1] ? `/hub/${m[1]}` : '/hub';
}

/**
 * The links the Android shortcuts and widget open (also listed in the page's hub/areas.ts). Kept as
 * JSON so the web tests can check them without compiling this folder's TypeScript, whose tsconfig
 * extends expo/tsconfig.base, installed only in mobile/node_modules.
 */
export const HUB_LINKS: readonly { id: string; label: string }[] = hubLinks;
