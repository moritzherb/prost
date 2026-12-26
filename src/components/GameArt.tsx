import type { CSSProperties, ReactElement, ReactNode } from 'react';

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
  const k = Math.min(62.77 / (y1 - y0), 62.4 / (x1 - x0));
  return (
    <>
      <defs>
        <mask id={`ga-${id}`}>
          <g fill="#fff">{shape}</g>
          <g fill="#000">{cut}</g>
        </mask>
      </defs>
      <g transform={`translate(32 32) scale(${k}) translate(${-(x0 + x1) / 2} ${-(y0 + y1) / 2})`}>
        <rect width="64" height="64" fill="#fff" mask={`url(#ga-${id})`} />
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
    <g key={i} transform={`rotate(${a} 32 64)`}>
      {!over && i > 0 && <rect x="20.2" y="18.2" width="23.6" height="33.6" rx="5" fill="#000" />}
      {!over && <rect x="22" y="20" width="20" height="30" rx="4.5" />}
      {mark(i)}
    </g>
  ));
/** The game's own suits (components/Suit.tsx), in their colours, in the middle of a card (the card's middle is 32, 35). */
const suit = (d: ReactNode, c: string) => <g fill={c} transform="translate(32 35) scale(0.6) translate(-12 -12)">{d}</g>;
const pips: ReactNode[] = [
  suit(<path d="M12 21.4 10.6 20C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.6 11.5z" />, '#e63946'),
  suit(<path d="M12 1.5 20 12l-8 10.5L4 12z" />, '#e63946'),
  suit(
    <>
      <circle cx="12" cy="6.6" r="4.6" />
      <circle cx="6.6" cy="13.4" r="4.6" />
      <circle cx="17.4" cy="13.4" r="4.6" />
      <circle cx="12" cy="11.6" r="3.4" />
      <path d="M10.6 12.5h2.8c.3 4.1 1.3 7 3.4 10H7.2c2.1-3 3.1-5.9 3.4-10z" />
    </>,
    '#17181a',
  ),
  suit(<path d="M12 1.5C9.2 5.4 3 9 3 13.8a4.6 4.6 0 0 0 7.7 3.4c-.3 2-1.2 3.6-2.9 5.3h8.4c-1.7-1.7-2.6-3.3-2.9-5.3A4.6 4.6 0 0 0 21 13.8C21 9 14.8 5.4 12 1.5z" />, '#17181a'),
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
      cut={
        <g fill="none" stroke="#000" strokeWidth="1.5" strokeLinecap="round">
          <path d="M17.4 12.6H46.6" />
          <path d="M24.5 12.6C23.2 15.5 20.8 18 17.7 19.2" />
          <path d="M39.5 12.6C40.8 15.5 43.2 18 46.3 19.2" />
          <path d="M32 13V19.5" />
        </g>
      }
    />
  ),
  'kings-cup': () => (
    <Flat id="cup" box={[16.7,  3.6,  46.5,  61.2]} shape={
        <>
          <g transform="translate(32 11.5) scale(0.62) translate(-32 -17.5)">
            <path d="M12 30L10 9L22 18L32 5L42 18L54 9L52 30Z" />
          </g>
          <ellipse cx="32" cy="29" rx="15" ry="3.8" />
          <path d="M17 29C17 39 22 44.5 30 46V57H34V46C42 44.5 47 39 47 29Z" />
          <ellipse cx="32" cy="58.5" rx="10.5" ry="3.2" />
        </>
      }
      cut={<ellipse cx="32" cy="29" rx="12.4" ry="2.5" />}
      extra={
        <g transform="translate(32 11.5) scale(0.62) translate(-32 -17.5)">
          <path d="M12 30L10 9L22 18L32 5L42 18L54 9L52 30Z" fill="#ffc61a" stroke="#ffc61a" strokeWidth="0.8" strokeLinejoin="round" />
        </g>
      }
    />
  ),
  klatschen: () => {
    // The game's own Slap hand (RatScrew.tsx, HandIcon, drawn on a 24 sheet): its lines in white over a
    // black filling, so nothing behind shows through it.
    const hand = (stroke: string, w: number, at: string) => (
      <g strokeLinecap="round" strokeLinejoin="round" transform={at}>
        <path d="M6 14V6a2 2 0 0 1 4 0V4a2 2 0 0 1 4 0V6a2 2 0 0 1 4 0V11Z" fill="#000" stroke="none" />
        <path d="M5 13L10 17.5L18 16V11H6Z" fill="#000" stroke="none" />
        <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15" fill="#000" stroke={stroke} strokeWidth={w} />
        <path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8" fill="none" stroke={stroke} strokeWidth={w} />
      </g>
    );
    const left = 'translate(1 9) scale(1.4)';
    const right = 'translate(63 9) scale(-1.4 1.4)';
    return (
      <Flat
        id="clap"
        box={[2.3,  0.0,  61.0,  40.6]}
        shape={
          <>
            {hand('#000', 1.8 + 2.4, left)}
            {hand('#fff', 1.8, left)}
            {hand('#000', 1.8 + 2.4, right)}
            {hand('#fff', 1.8, right)}
            <g fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round">
              <path d="M32 1.5V7M24 4.5L27 8.5M40 4.5L37 8.5" />
            </g>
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
        <g transform="translate(32 32) rotate(-10) scale(0.784)">
          <path d="M-6.5 -5.5A6.5 6.5 0 1 1 3.2 0.1C1 1.4 0 2.3 0 4.2" fill="none" stroke="#000" strokeWidth="4.4" strokeLinecap="round" />
          <circle cx="0" cy="10.5" r="2.5" />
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
            </g>
            <g transform={die(18, 40, -12)}>
              <rect x="-16.5" y="-16.5" width="33" height="33" rx="9" fill="#000" />
              <rect x="-13" y="-13" width="26" height="26" rx="6.5" />
            </g>
          </>
        }
        cut={null}
        extra={
          <>
            <g transform={die(47, 21, 14)}>
              <text y="0.5" textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="800" fontFamily="var(--font-display)" fill="#17181a">K</text>
            </g>
            <g transform={die(18, 40, -12)}>
              <text y="0.5" textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="800" fontFamily="var(--font-display)" fill="#e63946">A</text>
            </g>
          </>
        }
      />
    );
  },
  maexchen: () => (
    <Flat
      id="max"
      box={[6.9,  4.7,  59.5,  59.1]}
      shape={
        <>
          <g transform="translate(46 21) rotate(30)">
            <path d="M-8.5 -13A8.5 2.6 0 0 1 8.5 -13L13 11A13 4 0 0 1 -13 11Z" />
            <ellipse cx="0" cy="11" rx="13" ry="4" />
            <ellipse cx="0" cy="11" rx="9.6" ry="2.2" fill="#000" />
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
      extra={
        <g transform="translate(46 21) rotate(30)">
          <path d="M-8.5 -13A8.5 2.6 0 0 1 8.5 -13L13 11A13 4 0 0 1 -13 11Z" fill="#7b4a2b" />
          <ellipse cx="0" cy="11" rx="13.3" ry="4.3" fill="#925a35" />
          <ellipse cx="0" cy="11" rx="9.6" ry="2.2" fill="#6a3f24" />
        </g>
      }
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
    <Flat id="palace" box={[6.8,  12,  56.6,  55.6]} shape={
        <g transform="translate(0 56) scale(1 0.8122) translate(0 -56)">
          <rect x="10" y="30" width="44" height="26" />
          <rect x="7" y="20" width="14" height="36" />
          <rect x="43" y="20" width="14" height="36" />
          <rect x="23" y="10" width="18" height="46" />
        </g>
      }
      cut={
        <g transform="translate(0 56) scale(1 0.8122) translate(0 -56)">
          <rect x="11" y="17" width="3" height="7" />
          <rect x="47" y="17" width="3" height="7" />
          <rect x="26.5" y="7" width="3" height="7" />
          <rect x="34.5" y="7" width="3" height="7" />
          <rect x="30.8" y="20" width="2.4" height="6" rx="1.2" />
          <path d="M27 58V43a5 5 0 0 1 10 0V58Z" />
        </g>
      }
      extra={
        <>
          <rect x="17" y="14" width="1.1" height="12.8" fill="#7b4a2b" />
          <path d="M17 14L8.7 16.7L17 19.4Z" fill="#e63946" />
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
      extra={
        <g transform="translate(32 32) scale(0.1) translate(-352 -302)" fill="#f5b82e">
          <circle cx="118" cy="272" r="28" />
          <circle cx="426" cy="152" r="28" />
          <circle cx="587" cy="324" r="28" />
        </g>
      }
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
    <Flat id="bin" box={[10.6,  13.5,  50.9,  57.5]} shape={
        <>
          <g transform="rotate(-16 16 28)">
            <rect x="11" y="24.7" width="42" height="4.75" rx="2.4" />
            <rect x="25" y="19.2" width="14" height="8" rx="2.75" />
          </g>
          <path d="M16 31H48L45 58H19Z" />
        </>
      }
      cut={<path d="M24.5 37V52M32 37V52M39.5 37V52" fill="none" stroke="#000" strokeWidth="1.8" strokeLinecap="round" />}
    />
  ),
  'who-drinks': () => (
    <Flat id="bandit" box={[-0.5, 7.8, 57.5, 49.6]} shape={
        <>
          <rect x="6" y="8" width="40" height="42" rx="8" />
          <path d="M44 38H52V20" fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="52" cy="14.5" r="5" />
          <rect x="11" y="17" width="30" height="15" rx="3.5" fill="#000" />
        </>
      }
      cut={<rect x="19" y="37.5" width="14" height="2.4" rx="1.2" />}
      extra={
        <>
          <rect x="13" y="19" width="8" height="11" rx="1.2" fill="#e63946" shapeRendering="geometricPrecision" />
          <rect x="22" y="19" width="8" height="11" rx="1.2" fill="#2ec27e" shapeRendering="geometricPrecision" />
          <rect x="31" y="19" width="8" height="11" rx="1.2" fill="#e63946" shapeRendering="geometricPrecision" />
        </>
      }
    />
  ),
  'princess-treatment': () => (
    <Flat id="crowns" box={[9.6,  4.9,  53.4,  59.5]} shape={
        <>
          <path d="M12 30L10 9L22 18L32 5L42 18L54 9L52 30Z" transform="translate(0 30)" />
          <path d="M14 58L18 44L26 51L32 38L38 51L46 44L50 58Z" transform="translate(0 -33)" />
        </>
      }
      cut={
        <>
          <circle cx="20" cy="51" r="1.7" />
          <circle cx="32" cy="51" r="1.7" />
          <circle cx="44" cy="51" r="1.7" />
          <rect x="14" y="55.6" width="36" height="1.3" rx="0.65" />
          <circle cx="32" cy="16.5" r="1.9" />
          <circle cx="22" cy="19.5" r="1.3" />
          <circle cx="42" cy="19.5" r="1.3" />
          <rect x="15.5" y="22" width="33" height="1.1" rx="0.55" />
        </>
      }
    />
  ),
  'ten-but': () => (
    // "10" set in the game's own display font, like the card text in the game.
    <Flat
      id="ten"
      box={[3.0, 19.1, 61.0, 44.9]}
      shape={
        <text x="32" y="32" textAnchor="middle" dominantBaseline="central" fontSize="46" fontWeight="800" fontFamily="var(--font-display)" fill="#fff" style={{ fontVariantNumeric: 'lining-nums' }}>10</text>
      }
      cut={null}
    />
  ),
  party: () => (
    // Head, collar and body apart, with the same gap (8) between them; the body runs into its base.
    <Flat id="pawn" box={[18.1, 9.6, 45.0, 54.1]} shape={
        <g transform="translate(32 32) scale(0.1) translate(-350 -267)">
          <circle cx="350" cy="108" r="62" />
          <rect x="285" y="178" width="130" height="42" rx="21" />
          <path d="M312 228H388C388 320 410 386 461 418V440H239V418C290 386 312 320 312 228Z" />
          <rect x="215" y="418" width="270" height="72" rx="24" />
        </g>
      }
      cut={null}
    />
  ),
  'rat-screw': () => {
    // The game's own Slap hand (RatScrew.tsx, HandIcon, drawn on a 24 sheet): its lines in white over a
    // black filling, so nothing behind shows through it.
    const hand = (stroke: string, w: number, at: string) => (
      <g strokeLinecap="round" strokeLinejoin="round" transform={at}>
        <path d="M6 14V6a2 2 0 0 1 4 0V4a2 2 0 0 1 4 0V6a2 2 0 0 1 4 0V11Z" fill="#000" stroke="none" />
        <path d="M5 13L10 17.5L18 16V11H6Z" fill="#000" stroke="none" />
        <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15" fill="#000" stroke={stroke} strokeWidth={w} />
        <path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8" fill="none" stroke={stroke} strokeWidth={w} />
      </g>
    );
    const at = 'translate(13 5) scale(1.75)';
    return (
      <Flat
        id="slap"
        box={[10.4,  6.5,  52.5,  56.7]}
        shape={
          <>
            <rect x="12" y="21" width="36" height="35" rx="5" transform="rotate(-6 30 39)" />
            {hand('#000', 1.8 + 2.4, at)}
            {hand('#fff', 1.8, at)}
          </>
        }
        cut={null}
      />
    );
  },
  'color-clash': () => (
    <Flat
      id="clash"
      box={[4.5,  19.3,  58.9,  54.1]}
      shape={fanCards(() => null)}
      cut={null}
      extra={
        <>
          <defs>
            {FAN.map((_, i) => (
              <mask key={i} id={`ga-clash-c${i}`} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
                <rect width="64" height="64" fill="#fff" />
                {FAN.slice(i + 1).map((a) => (
                  <rect key={a} x="19.2" y="14.2" width="25.6" height="37.6" rx="5.5" fill="#000" transform={`rotate(${a} 32 64)`} />
                ))}
              </mask>
            ))}
          </defs>
          {FAN.map((a, i) => (
            <g key={a} mask={`url(#ga-clash-c${i})`}>
              <circle cx="32" cy="33" r="6.2" fill={['#e63946', '#f5b400', '#2ec27e', '#3a86ff'][i]} transform={`rotate(${a} 32 64)`} />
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
          <path d={starPath(33, 27, 5.8, 2.4)} />
        </>
      }
      extra={<path d={starPath(33, 27, 6.1, 2.6)} fill="#f5b82e" />}
    />
  ),
  'number-flip': () => (
    <Flat
      id="flip"
      box={[5.8,  17.6,  59.5,  45.5]}
      shape={
        <>
          <rect x="6" y="18" width="12" height="28" rx="3" />
          <rect x="20" y="18" width="12" height="28" rx="3" />
          <rect x="34" y="34" width="12" height="12" rx="3" />
          <rect x="48" y="18" width="12" height="28" rx="3" />
          {/* The numbers in the game's tile font (display, 800), cut out of the tiles. */}
          {[['1', 12], ['2', 26], ['4', 54]].map(([n, x]) => (
            <text key={n} x={x} y="32.5" textAnchor="middle" dominantBaseline="central" fontSize="11.5" fontWeight="800" fontFamily="var(--font-display)" fill="#000" style={{ fontVariantNumeric: 'lining-nums' }}>
              {n}
            </text>
          ))}
        </>
      }
      cut={null}
    />
  ),
  'mega-ttt': () => (
    <Flat id="ttt" box={[5.8,  5.8,  57.6,  57.6]} shape={
        <g transform="translate(6 6) scale(0.1083) translate(-110 -60)">
          {[110, 275, 441].flatMap((x) => [60, 225, 391].map((y) => <rect key={x + '-' + y} x={x} y={y} width="149" height="149" rx="8" />))}
          <g fill="none" stroke="#000" strokeWidth="23" strokeLinecap="round">
            <path d="M142 92L226 176M226 92L142 176" />
            <path d="M474 424L558 508M558 424L474 508" />
            <circle cx="350" cy="300" r="45.5" />
            <circle cx="184" cy="466" r="45.5" />
          </g>
        </g>
      }
      cut={null}
      extra={
        <g transform="translate(6 6) scale(0.1083) translate(-110 -60)" fill="none" strokeLinecap="round">
          <path d="M142 92L226 176M226 92L142 176M474 424L558 508M558 424L474 508" stroke="#e63946" strokeWidth="26" />
          <circle cx="350" cy="300" r="45.5" stroke="#3a86ff" strokeWidth="26" />
          <circle cx="184" cy="466" r="45.5" stroke="#3a86ff" strokeWidth="26" />
        </g>
      }
    />
  ),
  'beat-the-deck': () => (
    <Flat id="btd" box={[14.7,  5.8,  48.5,  57.6]} shape={<rect x="15" y="6" width="34" height="52" rx="7" />}
      cut={
        <>
          <path d="M32 14L43 28H21Z" />
          <path d="M21 35.6H43L32 49.6Z" />
        </>
      }
      extra={
        <>
          <path d="M32 14L43 28H21Z" fill="#2ec27e" stroke="#2ec27e" strokeWidth="0.6" strokeLinejoin="round" />
          <path d="M21 35.6H43L32 49.6Z" fill="#e63946" stroke="#e63946" strokeWidth="0.6" strokeLinejoin="round" />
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
      extra={
        <>
          <rect x="3.8" y="7.8" width="10.4" height="48.4" rx="3.2" fill="#e63946" />
          <rect x="49.8" y="7.8" width="10.4" height="48.4" rx="3.2" fill="#e63946" />
        </>
      }
    />
  ),
  vierer: () => (
    <Flat
      id="four"
      box={[4.5,  19.3,  58.9,  54.1]}
      shape={fanCards(() => null)}
      cut={null}
      extra={
        <>
          <defs>
            {FAN.map((_, i) => (
              <mask key={i} id={`ga-four-c${i}`} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
                <rect width="64" height="64" fill="#fff" />
                {FAN.slice(i + 1).map((a) => (
                  <rect key={a} x="20.2" y="18.2" width="23.6" height="33.6" rx="5" fill="#000" transform={`rotate(${a} 32 64)`} />
                ))}
              </mask>
            ))}
          </defs>
          {FAN.map((a, i) => (
            <g key={a} mask={`url(#ga-four-c${i})`}>
              <g transform={`rotate(${a} 32 64)`}>{pips[i]}</g>
            </g>
          ))}
        </>
      }
    />
  ),
  'pub-quiz': () => (
    <Flat id="buzz" box={[4.7,  17.2,  58.6,  56.6]} shape={
        <>
          <path d="M5 42L32 35L59 42V50L32 57L5 50Z" />
          <g transform="translate(32 40) scale(0.9) translate(-32 -40)">
            <path d="M12 38C12 26 21 15 32 15S52 26 52 38A20 6.6 0 0 1 12 38Z" fill="#000" stroke="#000" strokeWidth="3" strokeLinejoin="round" />
            <path d="M12 38C12 26 21 15 32 15S52 26 52 38A20 6.6 0 0 1 12 38Z" />
          </g>
        </>
      }
      cut={null}
      extra={
        <g transform="translate(32 40) scale(0.9) translate(-32 -40)">
          <path d="M12 38C12 26 21 15 32 15S52 26 52 38A20 6.6 0 0 1 12 38Z" fill="#e63946" stroke="#e63946" strokeWidth="0.5" />
        </g>
      }
    />
  ),
  'geo-bee': () => (
    <Flat id="globe" box={[8, 4, 56, 60]} shape={<path d="M32 4C21 4 12 13 12 24c0 15 20 36 20 36s20-21 20-36C52 13 43 4 32 4Z" />}
      cut={
        <>
          <circle cx="32" cy="24" r="12.5" />
        </>
      }
      extra={
        <g fill="#fff">
          <path d="M26 15c3 1 4 3 3 5s-4 2-4 5 3 3 3 6c-4-1-7-4-8-8 1-3 3-6 6-8Z" />
          <path d="M37 14c3 2 5 5 6 8-2 1-4 0-5 2s1 4-1 6c-2-2-2-5-4-6s-1-4 1-5 1-3 3-5Z" />
        </g>
      }
    />
  ),
  'quiz-board': () => (
    <Flat id="qboard" box={[4, 8, 60, 56]} shape={<rect x="4" y="8" width="56" height="48" rx="7" />}
      cut={
        <>
          {[0, 1, 2].map((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={10 + c * 16} y={14 + r * 13.3} width="12" height="9.3" rx="2.5" />))}
        </>
      }
      extra={
        <>
          <defs>
            <linearGradient id="qb-used" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#8b5fd6" />
              <stop offset="1" stopColor="#4a2a8a" />
            </linearGradient>
          </defs>
          {[[0, 0], [1, 1], [2, 2]].map(([r, c]) => <rect key={`${r}${c}`} x={10 + c * 16} y={14 + r * 13.3} width="12" height="9.3" rx="2.5" fill="url(#qb-used)" />)}
        </>
      }
    />
  ),
  'spin-bottle': () => (
    <Flat id="bottle" box={[16, 2, 48, 62]} shape={
        <g transform="rotate(30 32 32)">
          <path d="M28 2h8v6c0 5 2 9 5 13 3 4 4 8 4 13v24c0 3-2 4-4 4H23c-2 0-4-1-4-4V34c0-5 1-9 4-13 3-4 5-8 5-13z" />
        </g>
      }
      cut={
        <g transform="rotate(30 32 32)">
          <rect x="22" y="38" width="20" height="13" rx="2" />
        </g>
      }
    />
  ),
  'dice-roulette': () => (
    <Flat id="droul" box={[-0.5, -0.5, 64.5, 64.5]} shape={<rect x="6" y="6" width="52" height="52" rx="12" />}
      cut={
        <>
          {[[19, 19], [45, 19], [32, 32], [19, 45], [45, 45]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="5" />)}
        </>
      }
    />
  ),
  'cross-out': () => (
    <Flat id="xout" box={[4, 4, 60, 60]} shape={<rect x="4" y="4" width="56" height="56" rx="9" />}
      cut={
        <>
          {[0, 1, 2].map((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={9.5 + c * 16} y={9.5 + r * 16} width="13" height="13" rx="2.5" />))}
          <path d="M28.5 28.5l7 7m0-7l-7 7M12.5 12.5l7 7m0-7l-7 7M44.5 44.5l7 7m0-7l-7 7" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
        </>
      }
    />
  ),
  // Phase 3 games.
  war: () => (
    // A shield with a short sword on it.
    <Flat id="war" box={[4, 1, 60, 61]}
      shape={<path d="M32 1c7.6 5.2 16.2 7.5 26 8v21.3c0 16.2-10.8 27-26 33.5C16.8 57.3 6 46.5 6 30.3V9c9.8-.5 18.4-2.8 26-8z" />}
      cut={
        <g transform="translate(1.5 -1.5) rotate(45 32 32)">
          <path d="M27.6 16 32 9l4.4 7v24h-8.8z" />
          <rect x="21.5" y="38.5" width="21" height="5.6" rx="2.6" />
          <rect x="29" y="43" width="6" height="8" rx="1.6" />
          <circle cx="32" cy="52.5" r="4" />
        </g>
      }
    />
  ),
  pairs: () => {
    const heart = <path fill="#e63946" transform="translate(10 22) scale(0.62)" d="M12 21.4 10.6 20C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.6 11.5z" />;
    return (
      <Flat id="pairs" box={[4, 8, 60, 56]}
        shape={
          <>
            <rect x="5" y="10" width="25" height="36" rx="5" transform="rotate(-7 17.5 28)" />
            <rect x="34" y="18" width="25" height="36" rx="5" transform="rotate(7 46.5 36)" />
          </>
        }
        cut={null}
        extra={
          <>
            <g transform="rotate(-7 17.5 28)">{heart}</g>
            <g transform="rotate(7 46.5 36) translate(29 8)">{heart}</g>
          </>
        }
      />
    );
  },
  'ready-steady-go': () => (
    // The die that matters: a 6.
    <Flat id="rsg" box={[6, 6, 58, 58]} shape={<rect x="9" y="9" width="46" height="46" rx="11" transform="rotate(-8 32 32)" />}
      cut={<g transform="rotate(-8 32 32)">{[[21, 20], [21, 32], [21, 44], [43, 20], [43, 32], [43, 44]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="4.4" />)}</g>}
    />
  ),
  'double-trouble': () => {
    // The 6 x 6 board, a few squares already written on: those in colours of their own.
    const written: Record<string, string> = { '1 1': '#3d7bff', '4 2': '#e8409a', '2 4': '#1fb866' };
    const square = (c: number, r: number, fill?: string) => <rect key={`${c}${r}`} x={8.5 + c * 8} y={8.5 + r * 8} width="6" height="6" rx="1.4" fill={fill} />;
    const all = Array.from({ length: 36 }, (_, i) => [i % 6, Math.floor(i / 6)] as const);
    return (
      <Flat id="dbl" box={[4, 4, 60, 60]} shape={<rect x="4" y="4" width="56" height="56" rx="9" />}
        cut={<>{all.map(([c, r]) => !written[`${c} ${r}`] && square(c, r))}</>}
        extra={<>{all.map(([c, r]) => written[`${c} ${r}`] && square(c, r, written[`${c} ${r}`]))}</>}
      />
    );
  },
  'luck-of-the-irish': () => (
    // A four-leaf clover in one piece: the leaves run into each other.
    <Flat id="loti" box={[6, 3, 58, 60]}
      shape={
        <>
          {[-45, 45, 135, 225].map((a) => (
            <path key={a} transform={`translate(32 28) rotate(${a}) translate(0 1) scale(1.1 1.28) translate(-12 -21.4)`} d="M12 21.4 10.6 20C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.6 11.5z" />
          ))}
          <circle cx="32" cy="28" r="6.5" />
          <path d="M32 30c0 11 .2 16 1.4 20.2.7 2.7 1.9 5 3.7 7.2" fill="none" stroke="#fff" strokeWidth="4.8" strokeLinecap="round" />
        </>
      }
      cut={null}
    />
  ),
  'reverse-charades': () => {
    // What is it? ???
    const ask = (x: number) => (
      <g key={x} transform={`translate(${x} 0)`}>
        <path d="M-5.6 25.5a5.8 5.8 0 1 1 9.6 4.2C1.6 31.8 0 32.8 0 35.5" fill="none" stroke="#fff" strokeWidth="5.6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="0" cy="43.6" r="3.5" />
      </g>
    );
    return <Flat id="rc" box={[2, 17, 62, 47.5]} shape={<>{[11, 32, 53].map(ask)}</>} cut={null} />;
  },
  'pizza-box': () => (
    // One slice of pepperoni pizza: the crust on top, set off from the cheese.
    <Flat id="pz" box={[6, 4, 58, 61]}
      shape={<path d="M8.5 19.5C6 17.5 5.3 14 7.2 11.2 13 7 22 4.5 32 4.5s19 2.5 24.8 6.7c1.9 2.8 1.2 6.3-1.3 8.3L33.7 59.9c-.8 1.4-2.6 1.4-3.4 0z" />}
      cut={<path d="M3.5 25 9.5 21c6-4 13.8-6.3 22.5-6.3S48.5 17 54.5 21L60.5 25" fill="none" stroke="#000" strokeWidth="2.8" />}
      extra={<g fill="#d0342c">{[[23.5, 25.5], [39.5, 27], [31, 39.5]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="4.6" />)}</g>}
    />
  ),
  'kings-corner': () => (
    // A crown: three points over a band, a cut gem in the band.
    <Flat id="kc" box={[8, 12, 56, 54]}
      shape={
        <>
          <path d="M10 44L8 16L22 28L32 12L42 28L56 16L54 44Z" strokeLinejoin="round" />
          <rect x="10" y="47" width="44" height="7" rx="2" />
        </>
      }
      cut={<circle cx="32" cy="34" r="4.5" />}
    />
  ),
  elevens: () => (
    // A card with an 11 cut out of it.
    <Flat id="el" box={[14, 6, 50, 58]} shape={<rect x="14" y="6" width="36" height="52" rx="6" />}
      cut={<text x="32" y="32" textAnchor="middle" dominantBaseline="central" fontSize="30" fontWeight="800" fontFamily="var(--font-display)" style={{ fontVariantNumeric: 'lining-nums' }}>11</text>}
    />
  ),
  'twenty-one': () => {
    // Two cards fanned out; the front one is set off from the back one by a thin gap.
    const card = (a: number, gap = false) => (
      <rect x="20" y="10" width="28" height="42" rx="5" transform={`rotate(${a} 34 56)`}
        {...(gap ? { fill: '#000', stroke: '#000', strokeWidth: 3.6 } : {})} />
    );
    return (
      <Flat id="tw1" box={[6, 4, 58, 58]} shape={<>{card(-22)}{card(10, true)}{card(10)}</>}
        cut={<path transform="rotate(10 34 56)" d="M34 21L41 31L34 41L27 31Z" />}
      />
    );
  },
  gin: () => (
    // A cocktail glass with an olive.
    <Flat id="gin" box={[10, 10, 54, 56]}
      shape={<path d="M10 12H54L35 34V50H43V56H21V50H29V34Z" strokeLinejoin="round" />}
      cut={
        <>
          <circle cx="36" cy="19" r="4.5" />
          <rect x="20" y="15" width="16" height="2" rx="1" transform="rotate(-20 36 16)" />
        </>
      }
    />
  ),
  'six-stack': () => (
    // Six piles of cards, two rows of three.
    <Flat id="six" box={[8, 10, 56, 54]}
      shape={
        <>
          {[0, 1, 2].flatMap((c) => [0, 1].map((r) => <rect key={`${c}${r}`} x={8 + c * 17} y={10 + r * 23} width="14" height="21" rx="3" />))}
        </>
      }
      cut={null}
    />
  ),
  spoons: () => (
    // A spoon, lying across the tile.
    <Flat id="spn" box={[8, 8, 56, 56]}
      shape={
        <g transform="rotate(45 32 32)">
          <ellipse cx="32" cy="18" rx="10" ry="13" />
          <rect x="29" y="28" width="6" height="30" rx="3" />
        </g>
      }
      cut={null}
    />
  ),
  kemps: () => (
    // Only the eyes, one open and one winking: the secret signal.
    <Flat id="kmp" box={[2, 8, 62, 56]}
      shape={
        <>
          <circle cx="15" cy="32" r="10" />
          <path d="M37 34.8Q47.5 23.8 58 34.8" fill="none" stroke="#fff" strokeWidth="7.4" strokeLinecap="round" />
        </>
      }
      cut={null}
    />
  ),
  'who-am-i': () => (
    // Somebody with a note on their forehead: the question everybody else can answer.
    <Flat id="who" box={[8, 4, 56, 60]}
      shape={
        <>
          <circle cx="32" cy="24" r="20" />
          <path d="M8 60a24 13.5 0 0 1 48 0z" />
        </>
      }
      cut={
        <>
          <g transform="rotate(-5 32 15)">
            <rect x="19" y="5.5" width="26" height="19" rx="2" />
            <path d="M28.6 11.8a3.5 3.5 0 1 1 5.3 3c-1.3.8-1.9 1.3-1.9 2.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="32" cy="21.2" r="1.6" fill="#fff" />
          </g>
          <circle cx="25" cy="30" r="2.3" />
          <circle cx="39" cy="30" r="2.3" />
          <path d="M26.5 36.6q5.5 4 11 0" fill="none" stroke="#000" strokeWidth="2.4" strokeLinecap="round" />
        </>
      }
    />
  ),
  'low-tide': () => (
    // A shell with its ribs, and the water going out below it.
    <Flat id="lt" box={[8, 8, 56, 56]}
      shape={
        <>
          <path d="M32 44 11 28a21 20 0 0 1 42 0z" strokeLinejoin="round" stroke="#fff" strokeWidth="3" />
          <path d="M8 51q6-5 12 0t12 0 12 0 12 0" fill="none" stroke="#fff" strokeWidth="4.6" strokeLinecap="round" />
        </>
      }
      cut={<path d="M32 41V13M32 41 21 15.5M32 41 43 15.5M32 41 14 22M32 41 50 22" fill="none" stroke="#000" strokeWidth="2.4" strokeLinecap="round" />}
    />
  ),
};

/** The pictures in the flat style (Flat above): they carry their own shadow and sit dead centre on the tile. */
const FLAT = new Set(Object.keys(ART));

/** Whether a game has a picture of its own here. */
export const hasArt = (id: string) => id in ART;

/** A game's picture, sized by the font size round it (1.15em square). `color`: the tile it brings along where there is none (pop.css). */
export default function GameArt({ id, color }: { id: string; color: string }) {
  const Draw = ART[id];
  if (!Draw) return null;
  return (
    <svg className={FLAT.has(id) ? 'game-art flat' : 'game-art'} style={{ '--tile': color } as CSSProperties} viewBox="0 0 64 64" aria-hidden="true">
      <Draw />
    </svg>
  );
}
