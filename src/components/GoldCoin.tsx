import { type CSSProperties, type Ref } from 'react';
import heads from './coin/heads.webp?inline';
import tails from './coin/tails.webp?inline';
import './GoldCoin.css';

export type CoinSide = 'heads' | 'tails';

/** One face of the coin, flat (drawn by tools/coin.py). */
export const CoinFace = ({ side = 'heads', className = '' }: { side?: CoinSide; className?: string }) => (
  <img className={`gc-face ${className}`} src={side === 'heads' ? heads : tails} alt="" draggable={false} />
);

/** The rim: this many rings one behind the other, close enough to read as one thick edge. */
const RINGS = 9;

/**
 * A gold coin in 3D: the wordmark's p on one side, the logo's die on the other (upright again after half a turn
 * over its top), as thick as a real one. `ref` is the coin itself, to be turned; its size is --coin.
 */
export default function GoldCoin({ side = 'heads', ref }: { side?: CoinSide; ref?: Ref<HTMLSpanElement> }) {
  return (
    <span className="gc" ref={ref} aria-hidden="true" style={{ transform: `rotateX(${side === 'heads' ? 0 : 180}deg)` }}>
      {Array.from({ length: RINGS }, (_, i) => (
        <i key={i} style={{ '--z': i / (RINGS - 1) - 0.5 } as CSSProperties} />
      ))}
      <CoinFace className="front" />
      <CoinFace side="tails" className="back" />
    </span>
  );
}
