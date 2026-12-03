import type { Suit } from '../../lib/cards';

/** What each suit's racer wears (a car's paint, a saddle cloth, a collar), so the four lanes tell apart. */
export const SUIT_PAINT: Record<Suit, string> = {
  hearts: '#d62839',
  diamonds: '#f08a24',
  clubs: '#1f9d55',
  spades: '#2f3a4f',
};

/*
 * The racers as real little pictures (side view, facing right, standing on the lane's start line):
 * a horse, a sports car and a dog. Drawn here, not emoji, so they look the same on every phone.
 */
function Horse({ paint }: { paint: string }) {
  return (
    <>
      <path d="M17 30C7 33 4 47 9 61c5-8 7-17 14-22z" fill="#3b2415" />
      <path d="M62 44h9l-2 27h-7z" fill="#8a5a31" />
      <path d="M21 44h9l-2 27h-7z" fill="#8a5a31" />
      <path d="M16 30c0-8 12-10 28-9 14 1 24 1 30 5 2 8-2 18-10 20H28c-8 0-12-6-12-16z" fill="#a8703f" />
      <path d="M34 22h22v24H34z" fill={paint} opacity="0.95" />
      <path d="M30 44h9l-2 27h-7z" fill="#a8703f" />
      <path d="M70 44h9l-2 27h-7z" fill="#a8703f" />
      <path d="M66 28c4-12 10-20 18-22l8 8c-4 4-8 12-10 22-6 6-12 4-16-2z" fill="#a8703f" />
      <path d="M84 4c9-2 20 5 24 14 0 4-4 6-8 5l-9-7z" fill="#a8703f" />
      <path d="M66 26c4-11 10-19 18-22-2 8-6 16-8 26-4 0-8-2-10-4z" fill="#3b2415" />
      <path d="M86 5l2-8 4 8z" fill="#8a5a31" />
      <path d="M99 20c4 0 7-1 8-3" fill="none" stroke="#6e4222" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="97" cy="13" r="2" fill="#17120d" />
      <circle cx="97.6" cy="12.4" r="0.6" fill="#fff" />
      {[27, 35, 63, 72].map((x) => (
        <rect key={x} x={x - 1.5} y="68" width="9" height="5" rx="1.5" fill="#2a1a10" />
      ))}
    </>
  );
}

function Car({ paint }: { paint: string }) {
  return (
    <>
      <path d="M5 52c0-6 5-9 13-11l16-12c4-3 9-4 15-4h22c6 0 11 4 16 9l15 5c8 2 11 6 11 13v3H5z" fill={paint} />
      <path d="M38 33l12-7h22c5 0 8 3 12 8z" fill="#bfe3f5" />
      <path d="M58 26v8" stroke={paint} strokeWidth="2" />
      <path d="M8 49h108" stroke="rgba(0,0,0,0.25)" strokeWidth="1.4" />
      <rect x="2" y="30" width="16" height="3.5" rx="1.5" fill="#1a1a1c" transform="rotate(-8 10 31)" />
      <ellipse cx="113" cy="45" rx="3.5" ry="2.4" fill="#ffe27a" />
      <ellipse cx="9" cy="46" rx="2.4" ry="2" fill="#ff5a4e" />
      {[30, 94].map((x) => (
        <g key={x}>
          <circle cx={x} cy="56" r="11" fill="#17171a" />
          <circle cx={x} cy="56" r="5.5" fill="#c9ccd2" />
          <circle cx={x} cy="56" r="1.8" fill="#6d717a" />
        </g>
      ))}
    </>
  );
}

function Dog({ paint }: { paint: string }) {
  return (
    <>
      <path d="M21 33C11 28 8 18 12 8c6 5 11 12 16 22z" fill="#c68a4f" />
      <path d="M58 44h9l-1 25h-9z" fill="#b97d44" />
      <path d="M26 44h9l-1 25h-9z" fill="#b97d44" />
      <path d="M20 34c0-8 14-11 30-10 12 1 20 3 22 10 0 11-8 15-16 15H30c-7-2-10-8-10-15z" fill="#d9a066" />
      <path d="M36 46h9l-1 23h-9z" fill="#d9a066" />
      <path d="M66 44h9l-1 25h-9z" fill="#d9a066" />
      <path d="M66 30c0-7 6-11 12-10l4 14c-4 4-12 4-16-4z" fill={paint} opacity="0.95" />
      <path d="M72 24c3-9 12-13 20-9 6 3 9 9 8 14-4 5-14 6-22 4-3-2-5-5-6-9z" fill="#d9a066" />
      <path d="M90 22c8-2 17 2 17 8-1 5-9 6-17 4z" fill="#ecc690" />
      <circle cx="106" cy="28" r="2.8" fill="#1a1210" />
      <path d="M79 17c-9-2-13 10-9 19 7-1 12-9 12-16z" fill="#a8683a" />
      <circle cx="91" cy="23" r="2" fill="#17120d" />
      <circle cx="91.6" cy="22.4" r="0.6" fill="#fff" />
      <path d="M96 33c3 2 6 2 9 0" fill="none" stroke="#8a4a2a" strokeWidth="1.3" strokeLinecap="round" />
      {[31, 40, 61, 70].map((x) => (
        <ellipse key={x} cx={x} cy="70" rx="6" ry="3" fill="#efe3d2" />
      ))}
    </>
  );
}

/** A racer picture: `kind` is the race-figure look (horses, cars, dogs); the suit gives its paint. */
export default function RaceFigure({ kind, suit, className = '' }: { kind: string; suit: Suit; className?: string }) {
  const paint = SUIT_PAINT[suit];
  return (
    <svg className={`hs-pic ${className}`} viewBox="0 0 120 78" data-figure={kind} aria-hidden>
      {kind === 'cars' ? <Car paint={paint} /> : kind === 'dogs' ? <Dog paint={paint} /> : <Horse paint={paint} />}
    </svg>
  );
}
