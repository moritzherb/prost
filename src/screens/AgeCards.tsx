import type { CSSProperties, ReactNode } from 'react';
import { cardBack } from '../components/GameBar';
import { CardFace as Classic } from '../components/PlayingCard';
import { CardFace as Clash } from '../games/color-clash/ColorClash';
import { CardBack as SpellBack, CardFace as Spell } from '../games/fantasy/Fantasy';
import type { Faction } from '../games/fantasy/logic';
import kingsCup from '../games/kings-cup';
import lowTide from '../games/low-tide';
import '../games/low-tide/LowTide.css';
import TideCard from '../games/low-tide/TideCard';
import palace from '../games/palace';

/** The app's own back, in a game's colour. */
const back = (game: Parameters<typeof cardBack>[0]) => <span className="gate-back" style={cardBack(game)} />;
const spell = (faction: Faction, rank: number) => <Spell card={{ id: 0, kind: 'number', faction, rank }} />;
const classic = (value: number, suit: 'hearts' | 'spades') => (
  <span className="pcard up">
    <Classic card={{ value, suit }} />
  </span>
);

/**
 * The games' own cards, bottom one first: where each lies on a table 402 wide and 590 high (global.css, .gate-pile),
 * how far it is turned, its front and its back. None has a word on it, so there is nothing to translate. The two in
 * the top corners are of a middle shade: the phone's clock and battery are read over them, in black or white.
 */
const CARDS: [x: number, y: number, turn: number, front: ReactNode, back: ReactNode][] = [
  [-34, -46, -13, spell('nature', 6), <SpellBack />],
  [286, -30, 12, spell('astral', 1), <SpellBack />],
  [122, -28, 4, <span className="lt-card"><TideCard n={5} /></span>, back(lowTide)],
  [-46, 150, 8, classic(8, 'hearts'), back(kingsCup)],
  [292, 166, -9, <Clash card={{ id: 0, color: 'amber', kind: 'number', value: 7 }} />, <i className="cc-back" />],
  [22, 326, -10, spell('fire', 9), <SpellBack />],
  [230, 330, 11, classic(12, 'spades'), back(palace)],
  [124, 164, -4, <Spell card={{ id: 0, kind: 'archmage' }} />, <SpellBack />],
];

export default function AgeCards({ down }: { down: boolean }) {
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
