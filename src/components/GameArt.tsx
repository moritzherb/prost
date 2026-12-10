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

/** An open hand, drawn on a 700-wide sheet (thumb left, four fingers up, narrow gaps between them). */
const HandShape = () => (
  <>
    <rect x="281" y="67" width="55" height="300" rx="27.5" />
    <rect x="350" y="37" width="56" height="330" rx="28" />
    <rect x="420" y="83" width="55" height="290" rx="27.5" />
    <rect x="488" y="143" width="57" height="260" rx="28.5" />
    <path d="M281 290H545V425C545 505 480 562 395 562C320 562 258 520 228 440L262 365L281 340Z" />
    <rect x="-28" y="-72" width="56" height="144" rx="28" transform="translate(219 361) rotate(-36)" />
  </>
);

/** Four cards fanned from a point below them; each is cut off from the one behind by a thin gap. With
 *  `over`, only the marks are drawn (in their own colours, over the white). */
const FAN = [-33, -11, 11, 33];
const fanCards = (mark: (i: number) => ReactNode, over = false) =>
  FAN.map((a, i) => (
    <g key={i} transform={`rotate(${a} 32 66)`}>
      {!over && i > 0 && <rect x="19.2" y="14.2" width="25.6" height="37.6" rx="5.5" fill="#000" />}
      {!over && <rect x="21" y="16" width="22" height="34" rx="4.5" />}
      {mark(i)}
    </g>
  ));
/** The game's own suits (components/Suit.tsx), black, in the middle of a card (the card's middle is 32, 33). */
const suit = (d: ReactNode) => <g fill="#000" transform="translate(32 33) scale(0.66) translate(-12 -12)">{d}</g>;
const pips: ReactNode[] = [
  suit(<path d="M12 21.4 10.6 20C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.6 11.5z" />),
  suit(<path d="M12 1.5 20 12l-8 10.5L4 12z" />),
  suit(
    <>
      <circle cx="12" cy="6.6" r="4.6" />
      <circle cx="6.6" cy="13.4" r="4.6" />
      <circle cx="17.4" cy="13.4" r="4.6" />
      <circle cx="12" cy="11.6" r="3.4" />
      <path d="M10.6 12.5h2.8c.3 4.1 1.3 7 3.4 10H7.2c2.1-3 3.1-5.9 3.4-10z" />
    </>,
  ),
  suit(<path d="M12 1.5C9.2 5.4 3 9 3 13.8a4.6 4.6 0 0 0 7.7 3.4c-.3 2-1.2 3.6-2.9 5.3h8.4c-1.7-1.7-2.6-3.3-2.9-5.3A4.6 4.6 0 0 0 21 13.8C21 9 14.8 5.4 12 1.5z" />),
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
    <Flat id="cup" box={[15.2,  3.3,  48.0,  61.2]} shape={
        <>
          <path d="M17 18L15.5 6L24 12L32 3.5L40 12L48.5 6L47 18Z" />
          <ellipse cx="32" cy="29" rx="15" ry="3.8" />
          <path d="M17 29C17 39 22 44.5 30 46V57H34V46C42 44.5 47 39 47 29Z" />
          <ellipse cx="32" cy="58.5" rx="10.5" ry="3.2" />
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
  klatschen: () => (
    <Flat
      id="clap"
      box={[10.1,  3.3,  60.9,  59.1]}
      shape={
        <>
          <g transform="translate(38 27) rotate(40) scale(0.08) translate(-350 -300)">
            <HandShape />
          </g>
          <g transform="translate(26 38) rotate(40) scale(0.08) translate(-350 -300)">
            <g fill="#000" stroke="#000" strokeWidth="34" strokeLinejoin="round">
              <HandShape />
            </g>
            <HandShape />
          </g>
          <path d="M46 4.5L53 3.5L50 10.5Z" />
          <path d="M55 8.5L61 12L54 14.5Z" />
          <path d="M58.5 19L61.5 25L55 23.5Z" />
        </>
      }
      cut={null}
    />
  ),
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
    <Flat id="tie" box={[25.2,  10.2,  37.9,  52.9]} shape={
        <g transform="translate(32 32) scale(0.1) translate(-350 -300)">
          <path d="M312 85H388L372 143H328Z" />
          <path d="M328 156H372L415 420L350 515L285 420Z" />
        </g>
      }
      cut={null}
    />
  ),
  arschloch: () => (
    <Flat id="fool" box={[5.6,  14.0,  57.7,  48.7]} shape={
        <g transform="translate(32 32) scale(0.1) translate(-352 -302)">
          <path d="M240 458C238 380 205 300 140 262C175 235 245 250 290 285C300 215 350 180 405 165C395 200 410 260 428 302C470 275 540 285 570 320C490 340 468 400 465 458C440 478 260 478 240 458Z" />
          <circle cx="118" cy="272" r="27" />
          <circle cx="426" cy="152" r="27" />
          <circle cx="587" cy="324" r="27" />
        </g>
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
    <Flat id="bin" box={[10.1,  6.1,  50.6,  57.6]} shape={
        <>
          <g transform="rotate(-16 16 24)">
            <rect x="11" y="18" width="42" height="7" rx="3.5" />
            <rect x="25" y="11.5" width="14" height="7" rx="3.5" />
          </g>
          <path d="M16 30H48L45 58H19Z" />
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
    <Flat id="crowns" box={[9.7,  4.9,  53.4,  57.6]} shape={
        <>
          <path d="M12 30L10 9L22 18L32 5L42 18L54 9L52 30Z" />
          <path d="M14 58L18 44L26 51L32 38L38 51L46 44L50 58Z" />
        </>
      }
      cut={null}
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
    <Flat id="pawn" box={[18.1,  9.6,  45.0,  54.1]} shape={
        <g transform="translate(32 32) scale(0.1) translate(-350 -267)">
          <circle cx="350" cy="108" r="62" />
          <rect x="285" y="176" width="130" height="42" rx="21" />
          <path d="M312 228H388C388 320 410 380 458 410H242C290 380 312 320 312 228Z" />
          <rect x="215" y="420" width="270" height="72" rx="24" />
        </g>
      }
      cut={null}
    />
  ),
  'rat-screw': () => (
    <Flat id="hand" box={[14.8,  7.8,  49.3,  55.6]} shape={
        <g transform="translate(32 32) scale(0.0914) translate(-350 -300)">
          <HandShape />
        </g>
      }
      cut={null}
    />
  ),
  'color-clash': () => (
    <Flat
      id="clash"
      box={[-0.3,  15.3,  63.5,  56.4]}
      shape={fanCards(() => null)}
      cut={null}
      extra={
        <>
          <defs>
            {FAN.map((_, i) => (
              <mask key={i} id={`ga-clash-c${i}`} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
                <rect width="64" height="64" fill="#fff" />
                {FAN.slice(i + 1).map((a) => (
                  <rect key={a} x="19.2" y="14.2" width="25.6" height="37.6" rx="5.5" fill="#000" transform={`rotate(${a} 32 66)`} />
                ))}
              </mask>
            ))}
          </defs>
          {FAN.map((a, i) => (
            <g key={a} mask={`url(#ga-clash-c${i})`}>
              <circle cx="32" cy="33" r="6.2" fill={['#e63946', '#f5b400', '#2ec27e', '#3a86ff'][i]} transform={`rotate(${a} 32 66)`} />
            </g>
          ))}
        </>
      }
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
      box={[5.8,  11.7,  59.5,  51.6]}
      shape={
        <>
          <rect x="6" y="12" width="12" height="40" rx="3" />
          <rect x="20" y="12" width="12" height="40" rx="3" />
          <rect x="34" y="40" width="12" height="12" rx="3" />
          <rect x="48" y="12" width="12" height="40" rx="3" />
          <g fill="none" stroke="#000" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9.6 21.6L12.2 19.6V31" />
            <path d="M23 22a3.2 3.2 0 0 1 6 1.4c0 2.6-3.4 4-6 7.6H29.4" />
            <path d="M57 31H50.6M55 31V20L50.4 27.4H57.4" />
          </g>
        </>
      }
      cut={null}
    />
  ),
  'mega-ttt': () => (
    <Flat id="ttt" box={[5.8,  5.8,  57.6,  57.6]} shape={
        <g transform="translate(6 6) scale(0.1083) translate(-110 -60)">
          {[110, 275, 441].flatMap((x) => [60, 225, 391].map((y) => <rect key={x + '-' + y} x={x} y={y} width="149" height="149" rx="8" />))}
          <g fill="none" stroke="#000" strokeWidth="24" strokeLinecap="round">
            <path d="M142 92L226 176M226 92L142 176" />
            <path d="M474 424L558 508M558 424L474 508" />
            <circle cx="350" cy="300" r="42" strokeWidth="22" />
            <circle cx="184" cy="466" r="42" strokeWidth="22" />
          </g>
        </g>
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
          <rect x="26.2" y="22" width="1.6" height="20" />
          <rect x="36.2" y="22" width="1.6" height="20" />
        </>
      }
    />
  ),
  vierer: () => (
    <Flat
      id="four"
      box={[-0.3,  15.3,  63.5,  56.4]}
      shape={fanCards((i) => pips[i])}
      cut={null}
    />
  ),
  'pub-quiz': () => (
    <Flat id="buzz" box={[7.3,  9.9,  56.1,  52.9]} shape={
        <g transform="translate(32 32) scale(0.0914) translate(-350 -300)">
          <path d="M175 228C175 120 245 62 350 62C455 62 525 120 525 228C525 240 512 246 500 246H200C188 246 175 240 175 228Z" />
          <path d="M195 262C195 272 270 285 350 285C430 285 505 272 505 262V294C505 304 430 308 350 308C270 308 195 304 195 294Z" />
          <path d="M88 290L350 228L612 288L350 368Z" />
          <ellipse cx="350" cy="284" rx="172" ry="44" fill="#000" />
          <path d="M195 262C195 272 270 285 350 285C430 285 505 272 505 262V294C505 304 430 308 350 308C270 308 195 304 195 294Z" />
          <path d="M82 308L342 384V535L82 462Z" />
          <path d="M358 384L618 308V462L358 535Z" />
          <path d="M228 135C240 108 270 90 308 85M205 160L213 182" fill="none" stroke="#000" strokeWidth="11" strokeLinecap="round" />
        </g>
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
