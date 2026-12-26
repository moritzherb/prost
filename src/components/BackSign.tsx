import { useLayoutEffect, useRef } from 'react';
import type { GameDefinition } from '../games/types';
import GameArt from './GameArt';

/** The ink of a game's card backs: its own colour, dark enough for the cream print on it. */
export const cardBack = (game: GameDefinition) => ({ '--card-back': game.cardBack ?? `color-mix(in oklab, ${game.color} 62%, #1a0d10)` });

/** Puts the game's own sign on the backs of its cards. CSS can only print a picture there, so the
 *  drawing of its icon is copied into one, in the cream of the print. */
export default function BackSign({ id }: { id: string }) {
  const box = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const drawing = box.current?.querySelector('svg')?.outerHTML;
    if (!drawing) return;
    const picture = drawing.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"').replace(/fill="#fff" mask=/g, 'fill="#fff7e6" mask=');
    box.current?.closest<HTMLElement>('.play-screen')?.style.setProperty('--back-sign', `url("data:image/svg+xml,${encodeURIComponent(picture)}")`);
  }, [id]);
  return (
    <span ref={box} className="back-sign" aria-hidden>
      <GameArt id={id} color="" />
    </span>
  );
}
