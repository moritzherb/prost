import type { CSSProperties, ReactNode } from 'react';
import './Bubble.css';

/**
 * A speech bubble over a spot of a board (Double Trouble's squares, Pizza Box's circles). `x` and `y`:
 * the spot's upper edge, as shares of the box it stands in. Its tail points at the spot, and it never
 * sticks out at the sides. Put it away by tapping anywhere (the game's own root does that).
 */
export default function Bubble({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <div className="spot-bubble" role="status" style={{ '--x': `${x * 100}%`, left: `${x * 100}%`, top: `${y * 100}%` } as CSSProperties}>
      <span className="spot-bubble-box">{children}</span>
    </div>
  );
}
