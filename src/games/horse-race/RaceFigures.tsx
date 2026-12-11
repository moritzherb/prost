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
 * a horse, a sports car, a dog and a cat. Drawn here, not emoji, so they look the same on every phone.
 * Legs are round-ended strokes, so every leg, knee and hoof lines up whatever the coat.
 */

/** Colours of one animal: body, dark parts (mane, ears, tail), the legs on the far side, feet, muzzle, and its markings. */
type Coat = { body: string; dark: string; far: string; foot: string; muzzle: string; mark?: string };

export const COATS: Record<'horses' | 'dogs' | 'cats', Coat[]> = {
  horses: [
    { body: '#a8703f', dark: '#3b2415', far: '#8a5a31', foot: '#2a1a10', muzzle: '#8a5a31' },
    { body: '#c0622b', dark: '#6b2f14', far: '#a24f1f', foot: '#3a1d0e', muzzle: '#a24f1f' },
    { body: '#2e2e34', dark: '#111114', far: '#1f1f24', foot: '#0a0a0c', muzzle: '#4a4a52' },
    { body: '#bcc1ca', dark: '#6b7280', far: '#9aa0aa', foot: '#4b5563', muzzle: '#d9dce2' },
    { body: '#e2b866', dark: '#f6edd2', far: '#c99f4e', foot: '#7a5a2a', muzzle: '#f0d9a0' },
  ],
  dogs: [
    { body: '#d9a066', dark: '#a8683a', far: '#b97d44', foot: '#efe3d2', muzzle: '#ecc690' },
    { body: '#8a5a3a', dark: '#5b3a22', far: '#6f4529', foot: '#c9a98c', muzzle: '#b68a62' },
    { body: '#2f2f36', dark: '#16161b', far: '#222228', foot: '#8a6a4a', muzzle: '#5a5a63', mark: '#8a6a4a' },
    { body: '#f3f0e9', dark: '#2f2f36', far: '#d8d4ca', foot: '#f3f0e9', muzzle: '#ffffff', mark: '#2f2f36' },
    { body: '#9ba4ae', dark: '#5d6670', far: '#7c8590', foot: '#eef1f3', muzzle: '#eef1f3' },
  ],
  cats: [
    { body: '#e8903a', dark: '#b3601e', far: '#c97a2c', foot: '#f6e3c8', muzzle: '#f6e3c8', mark: '#b3601e' },
    { body: '#2d2d33', dark: '#15151a', far: '#202026', foot: '#2d2d33', muzzle: '#4a4a52' },
    { body: '#9aa0aa', dark: '#6b7280', far: '#7e8590', foot: '#d9dce2', muzzle: '#d9dce2', mark: '#6b7280' },
    { body: '#f3f1ec', dark: '#d9d4c8', far: '#dcd8cf', foot: '#f3f1ec', muzzle: '#ffffff' },
    { body: '#f3f1ec', dark: '#2d2d33', far: '#dcd8cf', foot: '#f3f1ec', muzzle: '#ffffff', mark: '#e8903a' },
  ],
};

/** A leg: a stroke from the body down to the ground, its foot a darker end. */
function Leg({ x, top = 46, knee = 58, ground = 70, lean = 1, w = 7, color, foot, foot_h = 5 }: { x: number; top?: number; knee?: number; ground?: number; lean?: number; w?: number; color: string; foot: string; foot_h?: number }) {
  const bottom = x + lean;
  return (
    <>
      <path d={`M${x} ${top}L${x + lean * 0.5} ${knee}L${bottom} ${ground - foot_h}`} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
      <path d={`M${bottom} ${ground - foot_h}L${bottom} ${ground}`} fill="none" stroke={foot} strokeWidth={w + 0.5} strokeLinecap="butt" />
    </>
  );
}

function Horse({ paint, coat: c }: { paint: string; coat: Coat }) {
  return (
    <>
      <path d="M18 30C8 34 5 47 10 61c6-7 8-16 15-22z" fill={c.dark} />
      <Leg x={25} lean={-1} color={c.far} foot={c.foot} />
      <Leg x={66} lean={1} color={c.far} foot={c.foot} />
      <path d="M16 32C16 24 28 22 44 23c14 1 24 1 31 5 4 10 0 21-12 22H30c-10 0-14-8-14-18z" fill={c.body} />
      <rect x="36" y="24" width="17" height="26" rx="3" fill={paint} opacity="0.95" />
      <Leg x={34} lean={-1} color={c.body} foot={c.foot} />
      <Leg x={75} lean={1} color={c.body} foot={c.foot} />
      <path d="M66 30C70 16 78 8 88 6l8 8c-4 6-8 16-12 26-8 6-14 0-18-10z" fill={c.body} />
      <path d="M88 6c10-2 20 6 24 16 0 5-5 6-9 4l-11-8z" fill={c.body} />
      <path d="M108 20c3 3 4 6 1 8-3 1-6-1-8-3z" fill={c.muzzle} />
      <path d="M66 30C70 16 78 8 88 6c-2 8-6 18-8 28z" fill={c.dark} />
      <path d="M87 7l2-8 5 9z" fill={c.dark} />
      <circle cx="98" cy="14" r="2" fill="#17120d" />
      <circle cx="98.6" cy="13.4" r="0.6" fill="#fff" />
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

function Dog({ paint, coat: c }: { paint: string; coat: Coat }) {
  return (
    <>
      <path d="M24 34C13 30 9 19 13 9c7 5 12 13 17 22z" fill={c.dark} />
      <Leg x={27} lean={-1} color={c.far} foot={c.foot} />
      <Leg x={58} lean={1} color={c.far} foot={c.foot} />
      <path d="M20 36C20 26 34 24 50 25c14 1 24 3 26 11 0 10-8 14-16 14H32c-7-1-12-6-12-14z" fill={c.body} />
      {c.mark && c.body === '#f3f0e9' && [[34, 32], [46, 38], [56, 30], [40, 44]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3" fill={c.mark} />)}
      <Leg x={35} lean={-1} color={c.body} foot={c.foot} />
      <Leg x={67} lean={1} color={c.body} foot={c.foot} />
      <path d="M68 36l8-10" stroke={paint} strokeWidth="5" strokeLinecap="round" />
      <path d="M70 28C72 18 82 14 92 16c8 2 12 8 12 14-4 6-14 8-24 6-6-1-9-4-10-8z" fill={c.body} />
      <path d="M92 23c8-1 16 3 16 8-2 4-10 5-16 2z" fill={c.muzzle} />
      <circle cx="107" cy="28.5" r="2.8" fill="#1a1210" />
      <path d="M79 17c-9-2-13 10-9 20 7-1 12-9 12-17z" fill={c.dark} />
      <circle cx="91" cy="23" r="2" fill="#17120d" />
      <circle cx="91.6" cy="22.4" r="0.6" fill="#fff" />
      <path d="M96 34c3 2 7 2 10 0" fill="none" stroke="#6a3a22" strokeWidth="1.3" strokeLinecap="round" />
    </>
  );
}

function Cat({ paint, coat: c }: { paint: string; coat: Coat }) {
  return (
    <>
      <path d="M25 42C9 42 5 27 12 14" fill="none" stroke={c.body === '#f3f1ec' ? c.dark : c.body} strokeWidth="6.5" strokeLinecap="round" />
      <Leg x={31} top={48} knee={59} lean={-1} color={c.far} foot={c.foot} w={6} foot_h={4} />
      <Leg x={59} top={48} knee={59} lean={1} color={c.far} foot={c.foot} w={6} foot_h={4} />
      <path d="M22 42C22 32 34 30 48 31c14 1 22 3 24 11 0 8-6 12-14 12H34c-8 0-12-5-12-12z" fill={c.body} />
      {c.mark && c.dark !== c.body && c.mark !== '#e8903a' && [38, 48, 58].map((x) => <path key={x} d={`M${x} 31l1 10`} stroke={c.mark} strokeWidth="3" strokeLinecap="round" />)}
      {c.mark === '#e8903a' && <path d="M40 31c8-1 14 2 14 8-6 3-14 2-14-8z" fill={c.mark} />}
      {c.mark === '#b3601e' && [38, 48, 58].map((x) => <path key={x} d={`M${x} 31l1 10`} stroke={c.mark} strokeWidth="3" strokeLinecap="round" />)}
      <Leg x={39} top={48} knee={59} lean={-1} color={c.body} foot={c.foot} w={6} foot_h={4} />
      <Leg x={67} top={48} knee={59} lean={1} color={c.body} foot={c.foot} w={6} foot_h={4} />
      <path d="M76 44q8 5 16 0" fill="none" stroke={paint} strokeWidth="4.5" strokeLinecap="round" />
      <path d="M73 22L74 6l11 8z" fill={c.body} />
      <path d="M99 22L98 6l-11 8z" fill={c.body} />
      <path d="M76 18l0-8 6 4z" fill="#f2b6b6" />
      <path d="M96 18l0-8-6 4z" fill="#f2b6b6" />
      <ellipse cx="86" cy="29" rx="14" ry="13" fill={c.body} />
      <ellipse cx="89" cy="35" rx="7" ry="5" fill={c.muzzle} />
      <circle cx="81" cy="27" r="2" fill="#17120d" />
      <circle cx="93" cy="27" r="2" fill="#17120d" />
      <path d="M86 32l-2.5 2.5h5z" fill="#e58a8a" />
      <path d="M100 32l9-2M100 35l9 1M72 33l-8-2M72 36l-8 1" stroke="#555" strokeWidth="0.8" strokeLinecap="round" />
    </>
  );
}

/** A random coat for each racer of a race (kept for the finish screen): different breeds, different colours. */
let coats: Record<string, number> = {};
export function newCoats() {
  const order = (n: number) => [...Array(n).keys()].sort(() => Math.random() - 0.5);
  const o = order(5);
  coats = { hearts: o[0], diamonds: o[1], clubs: o[2], spades: o[3] };
  return coats;
}
const coatOf = (kind: 'horses' | 'dogs' | 'cats', suit: Suit) => COATS[kind][coats[suit] ?? 0];

/** A racer picture: `kind` is the race-figure look (horses, cars, dogs, cats); the suit gives its paint. */
export default function RaceFigure({ kind, suit, className = '' }: { kind: string; suit: Suit; className?: string }) {
  const paint = SUIT_PAINT[suit];
  return (
    <svg className={`hs-pic ${className}`} viewBox="0 0 120 78" data-figure={kind} aria-hidden>
      {kind === 'cars' ? <Car paint={paint} /> : kind === 'dogs' || kind === 'cats' ? (kind === 'dogs' ? <Dog paint={paint} coat={coatOf('dogs', suit)} /> : <Cat paint={paint} coat={coatOf('cats', suit)} />) : <Horse paint={paint} coat={coatOf('horses', suit)} />}
    </svg>
  );
}
