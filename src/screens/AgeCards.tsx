import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { CardFace } from '../components/PlayingCard';
import { reducedMotion } from '../lib/cardFly';
import { native } from '../lib/native';
import { tintTop } from '../lib/themeColor';
import dieArt from './age/die.webp';
import drinkShadowArt from './age/drink-shadow.webp';
import drinkArt from './age/drink.webp';
import glassArt from './age/glass.webp';
import matShadowArt from './age/mat-shadow.webp';
import matArt from './age/mat.webp';
import rollArt from './age/roll.webp';
import shadowArt from './age/shadow.webp';
import { seen, swapper } from './age/swap';
import { THROW } from './age/throw';

const classic = (value: number, suit: 'hearts' | 'clubs') => (
  <span className="pcard up">
    <CardFace card={{ value, suit }} />
  </span>
);
/** A game without cards of its own: a picture from it, on a card of this colour. */
const picture = (ground: string, drawing: ReactNode) => (
  <svg viewBox="0 0 100 140">
    <rect width="100" height="140" rx="12" fill={ground} />
    {drawing}
  </svg>
);

const ten = <text x="50" y="62" textAnchor="middle" fontSize="58" fontWeight="800" style={{ fontFamily: 'var(--font-display)' }}>10</text>;
const TEN_OUT_OF_TEN = picture('#b79bf2', (
  <g fill="#2a1a5e">
    {ten}
    <g transform="rotate(180 50 70)">{ten}</g>
    <rect x="12" y="68" width="76" height="4" rx="2" />
  </g>
));

/** The fields of the board: column, row, colour. */
const FIELDS: [number, number, string][] = [
  [0, 0, '#ffc53d'], [1, 0, '#ff7eb6'], [2, 0, '#fffaf0'], [2, 1, '#ff8a3d'], [2, 2, '#c3a6ff'], [1, 2, '#ff5a4e'],
  [0, 2, '#b8f01e'], [0, 3, '#6cb6ff'], [0, 4, '#ffc53d'], [1, 4, '#ff7eb6'], [2, 4, '#fffaf0'],
];
const PARTY_BOARD = picture('#2a9d8f', (
  <>
    {FIELDS.map(([x, y, fill]) => <rect key={`${x}${y}`} x={8 + x * 29} y={8 + y * 25.4} width="26" height="22.4" rx="5" fill={fill} />)}
    <g transform="translate(79 121)" fill="#d92b3a">
      <path d="M-5 5C-3 1 -2.5 -3 -2.5 -6H2.5C2.5 -3 3 1 5 5Z" />
      <circle cy="-9" r="4.2" />
      <rect x="-6.5" y="4" width="13" height="3.6" rx="1.6" />
    </g>
  </>
));

const SNOUT = picture('#e8638f', (
  <>
    <ellipse cx="50" cy="70" rx="38" ry="28" fill="#ffb3cb" />
    <ellipse cx="37" cy="70" rx="7" ry="12" fill="#a32a57" />
    <ellipse cx="63" cy="70" rx="7" ry="12" fill="#a32a57" />
  </>
));

const WHO_AM_I = picture('#3d8fd1', (
  <>
    <path d="M10 140C12 112 30 106 50 106S88 112 90 140Z" fill="#ffc53d" />
    <rect x="41" y="90" width="18" height="24" rx="7" fill="#e8b48c" />
    <ellipse cx="50" cy="66" rx="29" ry="34" fill="#ffd2ab" />
    <path d="M20 62C16 30 34 22 52 23C72 23 84 34 80 62C76 52 74 46 70 42H30C26 46 23 52 20 62Z" fill="#4a2a1a" />
    <g transform="rotate(-6 50 43)">
      <rect x="30" y="28" width="40" height="30" rx="2" fill="#fff4a3" />
      <path d="M45.3 38C45.3 34.4 47.8 32.6 50.4 32.6C53.6 32.6 55.8 34.7 55.8 37.6C55.8 42.3 50.4 41.9 50.4 47" fill="none" stroke="#1d1d1f" strokeWidth="4.3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="50.4" cy="52" r="2.7" fill="#1d1d1f" />
    </g>
    <circle cx="39" cy="70" r="3.2" fill="#2a1d18" />
    <circle cx="61" cy="70" r="3.2" fill="#2a1d18" />
    <path d="M32 62.5Q38 58 44 62M56 60Q62 57 68 61" fill="none" stroke="#4a2a1a" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M42 84Q51 90 59 82" fill="none" stroke="#a8483a" strokeWidth="3" strokeLinecap="round" />
  </>
));

/**
 * Cards of the games, bottom one first: where the middle of each lies on a table 402 wide and 590 high (global.css,
 * .gate-pile) and how far it is turned. The top left one leaves its blank edge to the phone's clock. None has a word
 * on it, so there is nothing to translate.
 */
const CARDS: [x: number, y: number, turn: number, front: ReactNode][] = [
  [58, 276, 7, PARTY_BOARD],
  [349, 292, -9, SNOUT],
  [74, 128, -13, TEN_OUT_OF_TEN],
  [330, 70, 10, classic(5, 'clubs')],
  [138, 412, -8, classic(14, 'hearts')],
  [291, 426, 12, WHO_AM_I],
];

/** Pictures of the die in one row of roll.webp. */
const ACROSS = 8;

/** The die is thrown in from the right and comes to rest where it lies. Moved in shares of its own size, so it fits every phone. */
function throwDie(die: HTMLElement, shadow: HTMLElement): Animation[] {
  const end = THROW[THROW.length - 1];
  const [endX, endY, endZ] = end;
  const time = { duration: ((THROW.length - 1) * 1000) / 60, delay: 400, fill: 'backwards' as const };
  const [still, roll] = die.children;
  return [
    die.animate(
      // A wide window shows where it comes from: it fades in there.
      THROW.map((at, i) => ({ transform: seen(at, end, 4), opacity: Math.min(1, i / 4) })),
      time,
    ),
    // Its shadow (8 steps wide) falls away from the light, further and fainter the higher it is.
    shadow.animate(
      THROW.map(([x, y, z], i) => {
        const high = z - endZ;
        return { transform: `translate(${(x - endX + 0.54 * high) * 12.5}%, ${(endY - y + 0.46 * high) * 12.5}%) scale(${1 + high * 0.04})`, opacity: Math.min(1, i / 4) / (1 + Math.max(0, high) * 0.2) };
      }),
      time,
    ),
    roll.animate(
      THROW.map((_, i) => ({ transform: `translate(${(i % ACROSS) * (-100 / ACROSS)}%, ${Math.floor(i / ACROSS) * (-100 / ACROSS)}%)`, opacity: 1, easing: 'step-end' })),
      time,
    ),
    still.animate([{ opacity: 0 }, { opacity: 0 }], time),
  ];
}

export default function AgeCards({ young }: { young: boolean }) {
  const table = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const swap = useRef<ReturnType<typeof swapper>>(null);
  // The store app reaches under the phone's clock and battery: over the two light cards in the top corners they
  // read best dark. (A browser would colour its own bar with it.)
  useLayoutEffect(() => (native ? tintTop('#f7f4ec') : undefined), []);
  useLayoutEffect(() => {
    const [shadow, , die] = [...table.current!.children].slice(CARDS.length) as HTMLElement[];
    if (reducedMotion() || typeof die.animate !== 'function') return;
    const all = throwDie(die, shadow);
    for (const a of all) a.pause();
    let timer = 0;
    // Thrown once its pictures are there and the start-up screen no longer lies over it.
    const go = () => {
      if (document.getElementById('boot')) timer = window.setTimeout(go, 100);
      else for (const a of all) a.play();
    };
    Promise.all(Array.from(table.current!.querySelectorAll('img'), (i) => i.decode())).then(go, () => all.forEach((a) => a.finish()));
    return () => {
      window.clearTimeout(timer);
      for (const a of all) a.cancel();
    };
  }, []);
  useLayoutEffect(() => {
    if ((!young && !swap.current) || reducedMotion() || typeof bar.current!.animate !== 'function') return;
    (swap.current ??= swapper(bar.current!)).to(young);
  }, [young]);
  useLayoutEffect(() => () => swap.current?.stop(), []);
  return (
    <div className={`gate-pile${young ? ' young' : ''}`} aria-hidden>
      <div className="gate-table" ref={table}>
        {CARDS.map(([x, y, turn, front], i) => (
          <div key={i} className="gate-card" style={{ '--x': x, '--y': y, '--turn': `${turn}deg` } as CSSProperties}>
            {front}
          </div>
        ))}
        <img className="gate-shadow" src={shadowArt} alt="" />
        <div className="gate-bar" ref={bar}>
          <div className="gate-dark">
            <img className="gate-mat-shadow" src={matShadowArt} alt="" />
            <img className="gate-drink-shadow" src={drinkShadowArt} alt="" />
          </div>
          <img className="gate-mat" src={matArt} alt="" />
          <img className="gate-drink" src={drinkArt} alt="" />
          <img className="gate-glass" src={glassArt} alt="" />
          <img className="gate-mat lid" src={matArt} alt="" />
        </div>
        <span className="gate-die">
          <img src={dieArt} alt="" />
          <img className="gate-roll" src={rollArt} alt="" />
        </span>
      </div>
    </div>
  );
}
