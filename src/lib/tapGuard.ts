import { useRef } from 'react';

/** How long after a tap another one still belongs to it (a double tap). */
const DOUBLE_TAP_MS = 600;

/**
 * For a button that comes up right where the one just tapped was: `mark()` when the first is tapped,
 * and the second only acts once `ready()`. Else a double tap on the first presses both.
 */
export function useTapGuard() {
  const at = useRef(0);
  return { mark: () => void (at.current = Date.now()), ready: () => Date.now() - at.current > DOUBLE_TAP_MS };
}
