import type { ReactElement, ReactNode } from 'react';

/*
 * Each game's picture for its app icon, its splash and wherever the game shows as a little picture:
 * our own, drawn here, instead of the phone's emoji. One way of drawing for all of them (see Flat):
 * a white shape with parts cut out, on a soft shadow; 64 x 64. A game without one here keeps its emoji.
 */

type Art = () => ReactElement;

/**
 * The flat style of the newer icons, measured on the supplied Bus Driver icon (a tile 446 px wide):
 * a white shape, 71.1% of the tile tall and at most 76% wide, centred on it, with parts cut out (the
 * tile's colour shows through), and a soft shadow 1.5% of the tile down, blurred 2.4% (a standard
 * deviation), black at 33%. The art is 68% of the tile and 64 units wide, so 1 unit is 1.0625% of
 * the tile: the shape is 67.1 units tall (71.5 wide at most; drawn 2% larger, which is what measures the same on screen; then 7% smaller overall, by request: 66% of the tile tall, 70% wide at most) and the shadow 1.41 down, 2.26 blurred.
 * `box` is the shape's own extent (x0, y0, x1, y1), scaled and moved here to fit.
 */
const Flat = ({ id, box, shape, cut, extra }: { id: string; box: [number, number, number, number]; shape: ReactNode; cut: ReactNode; extra?: ReactNode }) => {
  const [x0, y0, x1, y1] = box;
  const k = Math.min(63.4 / (y1 - y0), 67.6 / (x1 - x0));
  return (
    <>
      <defs>
        <mask id={`ga-${id}`}>
          <g fill="#fff">{shape}</g>
          <g fill="#000">{cut}</g>
        </mask>
        <filter id={`ga-${id}-s`} filterUnits="userSpaceOnUse" x="-20" y="-20" width="104" height="104">
          <feDropShadow dx="0" dy="1.41" stdDeviation="2.26" floodColor="#000" floodOpacity="0.33" />
        </filter>
      </defs>
      <g transform={`translate(32 32) scale(${k}) translate(${-(x0 + x1) / 2} ${-(y0 + y1) / 2})`}>
        <g filter={`url(#ga-${id}-s)`}>
          <rect width="64" height="64" fill="#fff" mask={`url(#ga-${id})`} />
        </g>
        {extra}
      </g>
    </>
  );
};

/** A star with `n` points, outer radius R, inner r. */
const starPath = (cx: number, cy: number, R: number, r: number, n = 5) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const d = i % 2 ? r : R;
    return `${i ? 'L' : 'M'}${(cx + d * Math.cos(a)).toFixed(2)} ${(cy + d * Math.sin(a)).toFixed(2)}`;
  }).join('') + 'Z';

/** Four cards fanned from a point below them; each is cut off from the one behind by a thin gap. With
 *  `over`, only the marks are drawn (in their own colours, over the white). */
const FAN = [-24, -8, 8, 24];
const fanCards = (mark: (i: number) => ReactNode, over = false) =>
  FAN.map((a, i) => (
    <g key={i} transform={`rotate(${a} 32 66)`}>
      {!over && i > 0 && <rect x="19.2" y="14.2" width="25.6" height="37.6" rx="5.5" fill="#000" />}
      {!over && <rect x="21" y="16" width="22" height="34" rx="4.5" />}
      {mark(i)}
    </g>
  ));
const pips: ReactNode[] = [
  <path key="h" d="M28.5 31.5C23.5 28 22.5 24.2 25 22.2C26.8 20.8 28.5 22 28.5 23.6C28.5 22 30.2 20.8 32 22.2C34.5 24.2 33.5 28 28.5 31.5Z" fill="#000" />,
  <path key="d" d="M28.5 20L33.5 26L28.5 32L23.5 26Z" fill="#000" />,
  <g key="c" fill="#000"><circle cx="28.5" cy="22.2" r="3" /><circle cx="25.2" cy="27.6" r="3" /><circle cx="31.8" cy="27.6" r="3" /><path d="M28.5 26L30.4 32H26.6Z" /></g>,
  <path key="s" d="M28.5 20C33.5 23.6 34.5 27.4 32 29.4C30.2 30.8 28.5 29.6 28.5 28C28.5 29.6 26.8 30.8 25 29.4C22.5 27.4 23.5 23.6 28.5 20ZM28.5 28L30.6 32.5H26.4Z" fill="#000" />,
];

const ART: Record<string, Art> = {
  'bus-driver': () => (
    <Flat
      id="bus"
      box={[10.6, 12, 53.4, 52]}
      shape={
        <>
          <rect x="14" y="12" width="36" height="37" rx="7.5" />
          <rect x="10.6" y="21.6" width="4.4" height="8.7" rx="1.6" />
          <rect x="49" y="21.6" width="4.4" height="8.7" rx="1.6" />
          <rect x="17.3" y="44" width="6.8" height="8" rx="1.6" />
          <rect x="39.9" y="44" width="6.8" height="8" rx="1.6" />
        </>
      }
      cut={
        <>
          <rect x="18.8" y="20" width="26.4" height="12" />
          <circle cx="21.8" cy="40.3" r="3.1" />
          <circle cx="42.2" cy="40.3" r="3.1" />
        </>
      }
    />
  ),
  'hose-runter': () => (
    <Flat id="pants" box={[13.7,  7.8,  49.5,  56.6]} shape={<path d="M17 8H47L50 57H35.5L32 28L28.5 57H14Z" />}
      cut={null}
    />
  ),
  'kings-cup': () => (
    <Flat id="cup" box={[15.2,  3.3,  48.0,  59.5]} shape={
        <>
          <path d="M17 18L15.5 6L24 12L32 3.5L40 12L48.5 6L47 18Z" />
          <ellipse cx="32" cy="29" rx="15" ry="3.8" />
          <path d="M17 29C17 39 22 44.5 30 46V56H22V60H42V56H34V46C42 44.5 47 39 47 29Z" />
        </>
      }
      cut={
        <>
          <circle cx="32" cy="13" r="1.8" />
          <ellipse cx="32" cy="29" rx="12.4" ry="2.5" />
        </>
      }
    />
  ),
  klatschen: () => {
    // A hand upright, fingers up, the thumb on the `side` given: palm, four fingers, thumb, in one white piece.
    const hand = (side: number) => (
      <>
        <rect x="-12" y="-1" width="27" height="24" rx="11" />
        <rect x="-12" y="-14" width="6" height="22" rx="3" />
        <rect x="-5" y="-21" width="6" height="29" rx="3" />
        <rect x="2" y="-19" width="6" height="27" rx="3" />
        <rect x="9" y="-12" width="6" height="20" rx="3" />
        <g transform={`rotate(${-38 * side} ${14 * side} 14)`}>
          <rect x={side > 0 ? 12 : 4} y="0" width="6" height="22" rx="3" />
        </g>
      </>
    );
    return (
      <Flat
        id="clap"
        box={[5.8,  3.8,  57.4,  58.4]}
        shape={
          <>
            <g transform="translate(16.5 41) rotate(8) scale(0.76)">{hand(1)}</g>
            <g transform="translate(47.5 41) rotate(-8) scale(-0.76 0.76)">{hand(1)}</g>
            <rect x="30.8" y="4" width="2.4" height="9" rx="1.2" />
            <g transform="rotate(-36 32 22)"><rect x="30.8" y="5" width="2.4" height="8" rx="1.2" /></g>
            <g transform="rotate(36 32 22)"><rect x="30.8" y="5" width="2.4" height="8" rx="1.2" /></g>
          </>
        }
        cut={null}
      />
    );
  },
  'fuck-the-dealer': () => (
    <Flat
      id="ask"
      box={[13.6, 8.7, 50.4, 55.3]}
      shape={
        <g transform="translate(32 32) rotate(-10)">
          <rect x="-15" y="-21" width="30" height="42" rx="5" />
        </g>
      }
      cut={
        <g transform="translate(32 32) rotate(-10)">
          <path d="M-6.5 -5.5A6.5 6.5 0 1 1 3.2 0.1C1 1.4 0 2.3 0 4.2" fill="none" stroke="#000" strokeWidth="3.8" strokeLinecap="round" />
          <circle cx="0" cy="10.5" r="2.2" />
        </g>
      }
    />
  ),
  'five-thousand': () => {
    // Poker dice, as the game's: the King behind, the Ace in front, cut off from it by a thin gap.
    const die = (cx: number, cy: number, turn: number) => `translate(${cx} ${cy}) rotate(${turn})`;
    return (
      <Flat
        id="dice"
        box={[2.6, 5.3, 62.7, 55.4]}
        shape={
          <>
            <g transform={die(47, 21, 14)}>
              <rect x="-13" y="-13" width="26" height="26" rx="6.5" />
              <path d="M-3.5 -7V7M4.5 -7L-3.5 1.2M-1 -1.8L4.8 7" fill="none" stroke="#000" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </g>
            <g transform={die(18, 40, -12)}>
              <rect x="-16.5" y="-16.5" width="33" height="33" rx="9" fill="#000" />
              <rect x="-13" y="-13" width="26" height="26" rx="6.5" />
              <path d="M-5.5 7L0 -7L5.5 7M-3 2H3" fill="none" stroke="#000" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </>
        }
        cut={null}
      />
    );
  },
  maexchen: () => (
    <Flat
      id="max"
      box={[6.9,  4.6,  59.4,  59.2]}
      shape={
        <>
          <g transform="translate(46 21) rotate(30)">
            <path d="M-8 -14H8L12.5 11H-12.5Z" />
            <rect x="-14" y="12.4" width="28" height="5" rx="2.5" />
          </g>
          <g transform="translate(17 48) rotate(-10)">
            <rect x="-9" y="-9" width="18" height="18" rx="4.5" />
            <circle cx="-3.5" cy="-3.5" r="2.2" fill="#000" />
            <circle cx="3.5" cy="3.5" r="2.2" fill="#000" />
          </g>
          <g transform="translate(37 50) rotate(8)">
            <rect x="-9" y="-9" width="18" height="18" rx="4.5" />
            <circle cx="0" cy="0" r="2.4" fill="#000" />
          </g>
        </>
      }
      cut={null}
    />
  ),
  schweinerei: () => (
    <Flat id="snout" box={[6.8,  12.7,  56.6,  50.5]} shape={<ellipse cx="32" cy="32" rx="25" ry="19" />}
      cut={
        <>
          <ellipse cx="22.5" cy="32" rx="4.6" ry="6.6" transform="rotate(8 22.5 32)" />
          <ellipse cx="41.5" cy="32" rx="4.6" ry="6.6" transform="rotate(-8 41.5 32)" />
        </>
      }
    />
  ),
  speed: () => (
    <Flat id="bolt" box={[13.9,  4.1,  49.3,  59.2]} shape={<path d="M39 4L14 36H27L23 60L50 26H36Z" />}
      cut={null}
    />
  ),
  palace: () => (
    <Flat id="palace" box={[6.8,  9.7,  56.6,  55.6]} shape={
        <>
          <rect x="10" y="30" width="44" height="26" />
          <rect x="7" y="20" width="14" height="36" />
          <rect x="43" y="20" width="14" height="36" />
          <rect x="23" y="10" width="18" height="46" />
        </>
      }
      cut={
        <>
          <rect x="11" y="20" width="3" height="4" />
          <rect x="47" y="20" width="3" height="4" />
          <rect x="26.5" y="10" width="3" height="4" />
          <rect x="34.5" y="10" width="3" height="4" />
          <rect x="30.8" y="20" width="2.4" height="6" rx="1.2" />
          <path d="M27 56V43a5 5 0 0 1 10 0V56Z" />
        </>
      }
    />
  ),
  president: () => (
    <Flat id="tie" box={[20.8,  4.8,  42.6,  59.5]} shape={
        <>
          <path d="M23 5H41L32 19Z" />
          <path d="M29 17H35L43 50L32 60L21 50Z" />
        </>
      }
      cut={null}
    />
  ),
  arschloch: () => (
    <Flat id="fool" box={[5.4,  0.5,  57.7,  56.6]} shape={
        <>
          <path d="M20 57C10 50 5 33 10 15C13 26 20 38 32 44V57Z" />
          <path d="M44 57C54 50 59 33 54 15C51 26 44 38 32 44V57Z" />
          <path d="M27 57C28 40 30 22 32 8C34 22 36 40 37 57Z" />
          <circle cx="10" cy="12" r="4.2" />
          <circle cx="32" cy="5" r="4.2" />
          <circle cx="54" cy="12" r="4.2" />
        </>
      }
      cut={null}
    />
  ),
  'horse-race': () => (
    <Flat
      id="shoe"
      box={[9.5, 14.5, 54.5, 56.5]}
      shape={<path d="M21.53 20.6A17 17 0 1 0 42.47 20.6" fill="none" stroke="#fff" strokeWidth="11" strokeLinecap="round" />}
      cut={
        <>
          <circle cx="46.7" cy="25.5" r="1.9" />
          <circle cx="48.7" cy="36.95" r="1.9" />
          <circle cx="42.9" cy="47" r="1.9" />
          <circle cx="17.3" cy="25.5" r="1.9" />
          <circle cx="15.3" cy="36.95" r="1.9" />
          <circle cx="21.1" cy="47" r="1.9" />
        </>
      }
    />
  ),
  trash: () => (
    <Flat id="bin" box={[10.1,  4.1,  50.6,  57.6]} shape={
        <>
          <g transform="rotate(-16 16 22)">
            <rect x="11" y="16" width="42" height="7" rx="3.5" />
            <rect x="25" y="9.5" width="14" height="7" rx="3.5" />
          </g>
          <path d="M16 28H48L45 58H19Z" />
        </>
      }
      cut={null}
    />
  ),
  'who-drinks': () => (
    <Flat id="bandit" box={[7.8,  6.8,  55.6,  55.6]} shape={
        <>
          <rect x="8" y="8" width="38" height="48" rx="7" />
          <rect x="13" y="16" width="28" height="15" rx="3" fill="#000" />
          <circle cx="20" cy="23.5" r="3.2" />
          <circle cx="27" cy="23.5" r="3.2" />
          <circle cx="34" cy="23.5" r="3.2" />
          <rect x="49" y="14" width="4" height="24" rx="2" />
          <circle cx="51" cy="12" r="5" />
          <rect x="45" y="30" width="6" height="4" />
        </>
      }
      cut={
        <>
          <rect x="18" y="38" width="18" height="3" rx="1.5" />
          <rect x="13" y="46" width="28" height="4" rx="2" />
        </>
      }
    />
  ),
  'princess-treatment': () => (
    <Flat id="crowns" box={[9.7,  4.8,  53.4,  59.5]} shape={
        <>
          <path d="M12 26L10 9L22 17L32 5L42 17L54 9L52 26Z" />
          <rect x="12" y="28" width="40" height="4.5" rx="2" />
          <path d="M10 58L14 45L23 51L32 36L41 51L50 45L54 58Q32 62 10 58Z" />
        </>
      }
      cut={
        <>
          <circle cx="32" cy="19" r="2.4" />
          <circle cx="32" cy="51" r="2.4" />
        </>
      }
    />
  ),
  'ten-but': () => {
    // "10", the stroke the same all over: a flagged one and a rounded zero.
    const ten = (
      <g fill="none" stroke="#fff" strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 6L8 2V18" />
        <rect x="14" y="2" width="11" height="16" rx="5.5" />
      </g>
    );
    return (
      <Flat
        id="ten"
        box={[4.8,  5.8,  60.5,  55.4]}
        shape={
          <>
            <g transform="translate(4 6)">{ten}</g>
            <g transform="translate(34 36)">{ten}</g>
            <path d="M35.5 22L28.5 42" fill="none" stroke="#fff" strokeWidth="3.8" strokeLinecap="round" />
          </>
        }
        cut={null}
      />
    );
  },
  party: () => (
    <Flat id="pawn" box={[12.7,  5.3,  50.5,  55.4]} shape={
        <>
          <circle cx="32" cy="14" r="8.5" />
          <path d="M25 24.5H39L36.5 28C37 38 41 43 46 51H18C23 43 27 38 27.5 28Z" />
          <rect x="13" y="51" width="38" height="8" rx="4" />
          <path d="M32 5.5A8.5 8.5 0 0 1 32 22.5A5 8.5 0 0 0 32 5.5Z" fill="#8a8a8a" />
          <path d="M33.5 29H36.5C37 38 41 43 46 51H38C37.5 42 34.5 37 33.5 29Z" fill="#8a8a8a" />
          <rect x="13" y="55" width="38" height="4" rx="2" fill="#8a8a8a" />
        </>
      }
      cut={null}
    />
  ),
  'rat-screw': () => (
    <Flat id="hand" box={[5.9,  5.8,  48.5,  56.6]} shape={
        <>
          <rect x="17" y="30" width="32" height="27" rx="12" />
          <rect x="17" y="13" width="7" height="26" rx="3.5" />
          <rect x="25.3" y="6" width="7" height="30" rx="3.5" />
          <rect x="33.6" y="8" width="7" height="28" rx="3.5" />
          <rect x="42" y="15" width="7" height="24" rx="3.5" />
          <g transform="rotate(-42 17 44)"><rect x="9.5" y="34" width="7.5" height="22" rx="3.75" /></g>
        </>
      }
      cut={null}
    />
  ),
  'color-clash': () => (
    <Flat
      id="clash"
      box={[2.8,  15.2,  60.5,  53.9]}
      shape={fanCards(() => null)}
      cut={null}
      extra={fanCards((i) => <rect x="24" y="19.5" width="9" height="12" rx="3" fill={['#e63946', '#f5b400', '#2ec27e', '#3a86ff'][i]} />, true)}
    />
  ),
  spellbound: () => (
    <Flat id="hat" box={[4.8,  5.8,  58.6,  58.1]} shape={
        <>
          <ellipse cx="32" cy="52" rx="27" ry="6.5" />
          <path d="M17 52C22 38 26 22 32 8C33 5.5 36.5 5.5 38 8C43 18 44 36 47 52Z" />
        </>
      }
      cut={
        <>
          <path d="M18.6 44.5Q32 49 45.8 44.5L46.4 41.5Q32 46 18 41.5Z" />
          <path d={starPath(33, 27, 5.8, 2.4)} />
        </>
      }
    />
  ),
  'number-flip': () => (
    <Flat
      id="flip"
      box={[3.8,  6.8,  59.5,  56.1]}
      shape={
        <>
          <rect x="8" y="7" width="11" height="21" rx="2.5" />
          <rect x="21" y="7" width="11" height="21" rx="2.5" />
          <rect x="34" y="20" width="11" height="8" rx="2.5" />
          <rect x="47" y="7" width="11" height="21" rx="2.5" />
          <rect x="4" y="30.5" width="56" height="26" rx="6" />
          <path d="M12.6 14L14.6 12.4V22" fill="none" stroke="#000" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M24.2 14.6a2.7 2.7 0 0 1 5.1 1c0 2-2.6 3-5.1 6.4H29.8" fill="none" stroke="#000" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M55 22.5H49M53.2 22.5V12.6L48.6 18.5H55.4" fill="none" stroke="#000" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      }
      cut={null}
    />
  ),
  'mega-ttt': () => (
    <Flat id="ttt" box={[7.8,  7.8,  55.6,  55.6]} shape={
        <>
          <rect x="21.3" y="8" width="4" height="48" rx="2" />
          <rect x="38.7" y="8" width="4" height="48" rx="2" />
          <rect x="8" y="21.3" width="48" height="4" rx="2" />
          <rect x="8" y="38.7" width="48" height="4" rx="2" />
          <g transform="translate(32 32) rotate(45)"><rect x="-6" y="-1.9" width="12" height="3.8" rx="1.9" /></g>
          <g transform="translate(32 32) rotate(-45)"><rect x="-6" y="-1.9" width="12" height="3.8" rx="1.9" /></g>
          <circle cx="49.3" cy="14.7" r="5.6" />
          <circle cx="49.3" cy="14.7" r="2.2" fill="#000" />
          <circle cx="14.7" cy="49.3" r="5.6" />
          <circle cx="14.7" cy="49.3" r="2.2" fill="#000" />
        </>
      }
      cut={null}
    />
  ),
  'beat-the-deck': () => (
    <Flat id="btd" box={[14.7,  5.8,  48.5,  57.6]} shape={<rect x="15" y="6" width="34" height="52" rx="7" />}
      cut={
        <>
          <path d="M32 14L43 28H21Z" />
          <path d="M21 36H43L32 50Z" />
        </>
      }
    />
  ),
  accordion: () => (
    <Flat id="acc" box={[3.8,  7.8,  59.5,  55.6]} shape={
        <>
          <rect x="4" y="8" width="10" height="48" rx="3" />
          <rect x="50" y="8" width="10" height="48" rx="3" />
          <path d="M17 12L27 17L37 12L47 17V47L37 52L27 47L17 52Z" />
        </>
      }
      cut={
        <>
          <rect x="26.2" y="19" width="1.6" height="28" />
          <rect x="36.2" y="17" width="1.6" height="30" />
        </>
      }
    />
  ),
  vierer: () => (
    <Flat
      id="four"
      box={[2.8,  15.2,  60.5,  53.9]}
      shape={fanCards((i) => pips[i])}
      cut={null}
    />
  ),
  'pub-quiz': () => (
    <Flat id="buzz" box={[7.8,  13.7,  55.6,  54.6]} shape={
        <>
          <path d="M12 42C12 24 20 14 32 14C44 14 52 24 52 42Z" />
          <rect x="8" y="45" width="48" height="10" rx="5" />
        </>
      }
      cut={null}
    />
  ),
};

/** The pictures in the flat style (Flat above): they carry their own shadow and sit dead centre on the tile. */
const FLAT = new Set(Object.keys(ART));

/** Whether a game has a picture of its own here. */
export const hasArt = (id: string) => id in ART;

/** A game's picture, sized by the font size round it (1.15em square). */
export default function GameArt({ id }: { id: string }) {
  const Draw = ART[id];
  if (!Draw) return null;
  return (
    <svg className={FLAT.has(id) ? 'game-art flat' : 'game-art'} viewBox="0 0 64 64" aria-hidden="true">
      <Draw />
    </svg>
  );
}
