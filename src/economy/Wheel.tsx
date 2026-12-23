import { useEffect, useState } from 'react';
import { reducedMotion } from '../lib/cardFly';
import { wheelAngle, type WheelOdd } from './ads';

/** The wheel, turned to the server's result (it never picks one itself). */
export default function Wheel({ odds, result, onStop }: { odds: WheelOdd[]; result: number | null; onStop?: () => void }) {
  const total = odds.reduce((n, o) => n + o.weight, 0) || 1;
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (result === null) return;
    if (reducedMotion()) {
      setTurn(wheelAngle(odds, result));
      onStop?.();
      return;
    }
    const id = requestAnimationFrame(() => setTurn(wheelAngle(odds, result)));
    return () => cancelAnimationFrame(id);
  }, [odds, result]);
  let start = 0;
  const slices = odds.map((o, i) => {
    const size = (o.weight / total) * 360;
    const a0 = ((start - 90) * Math.PI) / 180;
    const a1 = ((start + size - 90) * Math.PI) / 180;
    const mid = ((start + size / 2 - 90) * Math.PI) / 180;
    start += size;
    return (
      <g key={o.multiplier}>
        <path d={`M50 50 L${50 + 48 * Math.cos(a0)} ${50 + 48 * Math.sin(a0)} A48 48 0 ${size > 180 ? 1 : 0} 1 ${50 + 48 * Math.cos(a1)} ${50 + 48 * Math.sin(a1)} Z`} className={`wheel-slice s${i % 4}`} />
        <text x={50 + 32 * Math.cos(mid)} y={50 + 32 * Math.sin(mid)} className="wheel-label">
          x{o.multiplier}
        </text>
      </g>
    );
  });
  return (
    <div className="wheel" aria-hidden="true">
      <span className="wheel-pointer" />
      <svg
        viewBox="0 0 100 100"
        className="wheel-disc"
        style={{ transform: `rotate(${turn}deg)`, transition: reducedMotion() ? 'none' : undefined }}
        onTransitionEnd={(e) => e.target === e.currentTarget && onStop?.()}
      >
        {slices}
      </svg>
    </div>
  );
}
