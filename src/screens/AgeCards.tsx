import { useLayoutEffect, type CSSProperties, type ReactNode } from 'react';
import { cardBack } from '../components/GameBar';
import { CardFace } from '../components/PlayingCard';
import pantsDown from '../games/hose-runter';
import gin from '../games/gin';
import horses from '../games/horse-race';
import party from '../games/party';
import pigs from '../games/schweinerei';
import tenBut from '../games/ten-but';
import whoAmI from '../games/who-am-i';
import { native } from '../lib/native';
import { tintTop } from '../lib/themeColor';

/** The app's own back, in a game's colour. */
const back = (game: Parameters<typeof cardBack>[0]) => <span className="gate-back" style={cardBack(game)} />;
const classic = (value: number, suit: 'hearts' | 'diamonds' | 'clubs') => (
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
 * Cards of the games, bottom one first: where each lies on a table 402 wide and 590 high (global.css, .gate-pile),
 * how far it is turned, its front and its back. None has a word on it, so there is nothing to translate. One of the
 * Horses lies face down already.
 */
const CARDS: [x: number, y: number, turn: number, front: ReactNode, back: ReactNode][] = [
  [-34, -46, -13, TEN_OUT_OF_TEN, back(tenBut)],
  [286, -30, 12, classic(5, 'clubs'), back(gin)],
  [122, -28, 4, PARTY_BOARD, back(party)],
  [-46, 150, 8, classic(10, 'diamonds'), back(pantsDown)],
  [292, 166, -9, SNOUT, back(pigs)],
  [22, 326, -10, back(horses), back(horses)],
  [230, 330, 11, WHO_AM_I, back(whoAmI)],
  [124, 164, -4, classic(14, 'hearts'), back(horses)],
];

export default function AgeCards({ down }: { down: boolean }) {
  // The store app reaches under the phone's clock and battery: over the two light cards in the top corners they
  // read best dark, over their backs light. (A browser would colour its own bar with it.)
  useLayoutEffect(() => (native ? tintTop(down ? '#4b3a66' : '#f7f4ec') : undefined), [down]);
  return (
    <div className={`gate-pile${down ? ' down' : ''}`} aria-hidden>
      <div className="gate-table">
        {CARDS.map(([x, y, turn, front, reverse], i) => (
          <div key={i} className="gate-card" style={{ '--x': x, '--y': y, '--turn': `${turn}deg`, '--i': i } as CSSProperties}>
            <div className="gate-flip">
              <div className="gate-side">{front}</div>
              <div className="gate-side reverse">{reverse}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
