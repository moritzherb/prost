import type { ReactElement, ReactNode } from 'react';

/*
 * Each game's picture for its app icon, its splash and wherever the game shows as a little picture:
 * our own, drawn here, instead of the phone's emoji. One way of drawing for all of them (see Flat):
 * a white shape with parts cut out, on a soft shadow; 64 x 64. A game without one here keeps its emoji.
 */

type Art = () => ReactElement;

/** A heart, `s` wide, its top middle at (x, y). */
const heart = (x: number, y: number, s: number) =>
  `M${x} ${y + s * 0.28}c${-s * 0.12} ${-s * 0.32} ${-s * 0.5} ${-s * 0.34} ${-s * 0.5} ${-s * 0.02}c0 ${s * 0.26} ${s * 0.3} ${s * 0.44} ${s * 0.5} ${s * 0.62}c${s * 0.2} ${-s * 0.18} ${s * 0.5} ${-s * 0.36} ${s * 0.5} ${-s * 0.62}c0 ${-s * 0.32} ${-s * 0.38} ${-s * 0.3} ${-s * 0.5} ${s * 0.02}z`;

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
const FAN = [-27, -9, 9, 27];
const fanCards = (mark: (i: number) => ReactNode, over = false) =>
  FAN.map((a, i) => (
    <g key={i} transform={`rotate(${a} 32 60)`}>
      {!over && i > 0 && <rect x="19.2" y="14.2" width="25.6" height="37.6" rx="5.5" fill="#000" />}
      {!over && <rect x="21" y="16" width="22" height="34" rx="4.5" />}
      {mark(i)}
    </g>
  ));
const pips: ReactNode[] = [
  <path key="h" d={heart(32, 20, 11)} fill="#000" />,
  <path key="d" d="M32 19L37.5 25.5L32 32L26.5 25.5Z" fill="#000" />,
  <g key="c" fill="#000"><circle cx="32" cy="21.5" r="2.8" /><circle cx="28.6" cy="27.4" r="2.8" /><circle cx="35.4" cy="27.4" r="2.8" /></g>,
  <g key="s" fill="#000"><path d={heart(32, 20, 11)} transform="rotate(180 32 25.5)" /><path d="M32 25L34 31H30Z" /></g>,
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
    <Flat id="pants" box={[14.7,  7.8,  48.5,  55.6]} shape={<path d="M18 8H46L49 56H35.5L32 27L28.5 56H15Z" />}
      cut={
        <>
          <rect x="18" y="14" width="28" height="1.8" />
          <rect x="31.1" y="15" width="1.8" height="12" />
          <circle cx="38" cy="11" r="1.1" />
        </>
      }
    />
  ),
  'kings-cup': () => (
    <Flat id="cup" box={[11.7,  3.8,  51.5,  61.5]} shape={
        <>
          <path d="M14 26L12 8L23 16L32 4L41 16L52 8L50 26Z" />
          <ellipse cx="32" cy="38" rx="16" ry="4" />
          <path d="M16 38C16 49 22 54 30 55.5V59H21V62H43V59H34V55.5C42 54 48 49 48 38Z" />
        </>
      }
      cut={
        <>
          <circle cx="32" cy="19" r="2.4" />
          <ellipse cx="32" cy="38" rx="13.4" ry="2.7" />
        </>
      }
    />
  ),
  klatschen: () => {
    // A hand upright round its middle: palm, thumb on the `side` given, finger slits cut.
    const hand = (side: number) => (
      <>
        <rect x="-8" y="-15" width="16" height="30" rx="8" />
        <ellipse cx={8.5 * side} cy="3" rx="3.6" ry="7" />
        <rect x="-3.4" y="-17" width="1.6" height="11" rx="0.8" fill="#000" />
        <rect x="1.8" y="-17" width="1.6" height="11" rx="0.8" fill="#000" />
      </>
    );
    return (
      <Flat
        id="clap"
        box={[10.9,  0.8,  53.3,  54.4]}
        shape={
          <>
            <g transform="translate(43 38) rotate(32) scale(0.92)">{hand(-1)}</g>
            <g transform="translate(22 42) rotate(-32) scale(0.92)">
              <rect x="-11" y="-18" width="22" height="36" rx="11" fill="#000" />
              {hand(1)}
            </g>
            <g transform="rotate(-38 32 22)"><rect x="30.8" y="3" width="2.4" height="8" rx="1.2" /></g>
            <rect x="30.8" y="1" width="2.4" height="8" rx="1.2" />
            <g transform="rotate(38 32 22)"><rect x="30.8" y="3" width="2.4" height="8" rx="1.2" /></g>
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
      box={[6.9,  6.3,  53.6,  59.2]}
      shape={
        <>
          <g transform="translate(43 22) rotate(14)">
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
    <Flat id="tie" box={[16.8,  5.8,  46.5,  59.5]} shape={
        <>
          <path d="M25 6H39L41 17H23Z" />
          <path d="M23 19.5H41L47 52L32 60L17 52Z" />
        </>
      }
      cut={
        <>
          <path d="M21 33L43 28M20 41L44 36M19 49L45 44" fill="none" stroke="#000" strokeWidth="2.2" />
        </>
      }
    />
  ),
  arschloch: () => (
    <Flat id="fool" box={[8.7,  0.8,  54.6,  53.1]} shape={
        <>
          <path d="M10 41C7 26 11 17 18 11C20 22 24 31 29 41Z" />
          <path d="M23 41C25 24 28 12 32 6C36 12 39 24 41 41Z" />
          <path d="M54 41C57 26 53 17 46 11C44 22 40 31 35 41Z" />
          <rect x="9" y="43.5" width="46" height="10" rx="5" />
          <circle cx="16" cy="9.5" r="3.6" />
          <circle cx="32" cy="4.6" r="3.6" />
          <circle cx="48" cy="9.5" r="3.6" />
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
    <Flat id="bin" box={[10.7,  7.8,  52.5,  57.6]} shape={
        <>
          <rect x="25" y="8" width="14" height="6" rx="3" />
          <rect x="11" y="15" width="42" height="6.5" rx="3.25" />
          <path d="M16 25H48L45 58H19Z" />
        </>
      }
      cut={
        <>
          <rect x="24" y="30" width="2.2" height="22" rx="1.1" />
          <rect x="30.9" y="30" width="2.2" height="22" rx="1.1" />
          <rect x="37.8" y="30" width="2.2" height="22" rx="1.1" />
        </>
      }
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
    // "10" in the shape the game's badge has, twice, with a slash between.
    const ten = (
      <>
        <path d="M7 0H12V20H7Z" />
        <path d="M7 1.6L0 7V11L7 6Z" />
        <rect x="14" y="0" width="12" height="20" rx="6" />
        <rect x="17.4" y="4.6" width="5.2" height="10.8" rx="2.6" fill="#000" />
      </>
    );
    return (
      <Flat
        id="ten"
        box={[5.8,  6.8,  57.4,  55.6]}
        shape={
          <>
            <g transform="translate(6 7) scale(0.9)">{ten}</g>
            <g transform="translate(34.5 37) scale(0.9)">{ten}</g>
            <path d="M40 8H45L25 56H20Z" />
          </>
        }
        cut={null}
      />
    );
  },
  party: () => (
    <Flat id="pawn" box={[12.7,  5.8,  50.6,  57.6]} shape={
        <>
          <circle cx="32" cy="14" r="8" />
          <rect x="22" y="23" width="20" height="4.5" rx="2.25" />
          <path d="M26 29.5H38C38 38 41 43 46 48.5H18C23 43 26 38 26 29.5Z" />
          <rect x="13" y="50" width="38" height="8" rx="4" />
        </>
      }
      cut={null}
    />
  ),
  'rat-screw': () => (
    <Flat id="ers" box={[2.1,  9.7,  60.7,  61.4]} shape={
        <>
          <path d="M26 8L50 52H2Z" />
          <g transform="rotate(12 54 40)">
            <rect x="50.5" y="36" width="7" height="22" rx="1" />
            <rect x="48" y="31" width="12" height="6" rx="3" />
            <path d="M50.5 58L54 63L57.5 58Z" />
          </g>
          <circle cx="12" cy="57" r="3.6" fill="#8a8a8a" />
        </>
      }
      cut={
        <>
          <path d="M26 8L26 52" fill="none" stroke="#000" strokeWidth="1.8" />
          <g transform="rotate(12 54 40)">
            <rect x="51" y="43" width="6" height="1.5" />
            <rect x="51" y="47" width="6" height="1.5" />
            <rect x="51" y="51" width="6" height="1.5" />
            <rect x="53.1" y="31" width="1.8" height="6" />
          </g>
        </>
      }
    />
  ),
  'color-clash': () => (
    <Flat
      id="clash"
      box={[-0.3,  15.2,  63.5,  56.1]}
      shape={fanCards(() => null)}
      cut={null}
      extra={fanCards((i) => <ellipse cx="32" cy="29" rx="5.6" ry="7.6" transform="rotate(25 32 29)" fill={['#e63946', '#f5b400', '#2ec27e', '#3a86ff'][i]} />, true)}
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
    <Flat id="flip" box={[8.7,  8.7,  54.6,  54.6]} shape={<rect x="9" y="9" width="46" height="46" rx="10" />}
      cut={<g fill="none" stroke="#000" strokeWidth="5" strokeLinecap="round" transform="rotate(180 32 32)"><circle cx="32" cy="38.5" r="8" /><path d="M38.5 16C29 18 24 27 24 38.5" /></g>}
    />
  ),
  'mega-ttt': () => (
    <Flat id="ttt" box={[7.8,  7.8,  55.6,  55.6]} shape={
        <>
          <rect x="21.3" y="8" width="4" height="48" rx="2" />
          <rect x="38.7" y="8" width="4" height="48" rx="2" />
          <rect x="8" y="21.3" width="48" height="4" rx="2" />
          <rect x="8" y="38.7" width="48" height="4" rx="2" />
          <g transform="translate(14.7 14.7) rotate(45)"><rect x="-6" y="-1.9" width="12" height="3.8" rx="1.9" /></g>
          <g transform="translate(14.7 14.7) rotate(-45)"><rect x="-6" y="-1.9" width="12" height="3.8" rx="1.9" /></g>
          <g transform="translate(49.3 49.3) rotate(45)"><rect x="-6" y="-1.9" width="12" height="3.8" rx="1.9" /></g>
          <g transform="translate(49.3 49.3) rotate(-45)"><rect x="-6" y="-1.9" width="12" height="3.8" rx="1.9" /></g>
          <circle cx="32" cy="32" r="6" />
          <circle cx="32" cy="32" r="2.4" fill="#000" />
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
          <path d="M17 12L24.5 16L32 12L39.5 16L47 12V52L39.5 48L32 52L24.5 48L17 52Z" />
        </>
      }
      cut={
        <>
          <rect x="23.7" y="15" width="1.6" height="34" />
          <rect x="31.2" y="13" width="1.6" height="38" />
          <rect x="38.7" y="15" width="1.6" height="34" />
          <circle cx="9" cy="19" r="1.9" />
          <circle cx="9" cy="27" r="1.9" />
          <circle cx="9" cy="35" r="1.9" />
          <circle cx="55" cy="19" r="1.9" />
          <circle cx="55" cy="27" r="1.9" />
          <circle cx="55" cy="35" r="1.9" />
        </>
      }
    />
  ),
  vierer: () => (
    <Flat
      id="four"
      box={[-0.3,  15.2,  63.5,  56.1]}
      shape={fanCards((i) => pips[i])}
      cut={null}
    />
  ),
  'pub-quiz': () => (
    <Flat id="buzz" box={[6.8,  12.7,  56.6,  56.6]} shape={
        <>
          <path d="M13 40C13 22 21 13 32 13C43 13 51 22 51 40Z" />
          <rect x="7" y="43" width="50" height="14" rx="6" />
        </>
      }
      cut={<path d="M21.5 33C21.5 26 25.5 21 31 19.5" fill="none" stroke="#000" strokeWidth="2.6" strokeLinecap="round" />}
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
