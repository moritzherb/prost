import type { ReactNode } from 'react';
import Tap from '../../components/Tap';
import { t, tx } from '../../i18n';
import Suit from '../../components/Suit';
import { SUITS, type Suit as SuitName } from '../../lib/cards';
import type { Guess, Outcome, QuestionId } from './logic';
import Glyph from '../../components/Glyph';
import type { GlyphName } from '../../lib/glyphs';

const SUIT_LABEL: Record<SuitName, string> = { hearts: tx('Hearts'), diamonds: tx('Diamonds'), spades: tx('Spades'), clubs: tx('Clubs') };

/** The big answer buttons for each Bus Driver question (used in part 1 and the bus ride). */
export default function Answers({ questionId, onAnswer }: { questionId: QuestionId; onAnswer: (g: Guess) => void }) {
  const btn = (key: string, symbol: ReactNode, label: string, tone: string, guess: Guess) => (
    <Tap key={key} className={`answer-btn ${tone}`} onClick={() => onAnswer(guess)}>
      <span className="answer-symbol">{symbol}</span>
      <span className="answer-label">{label}</span>
    </Tap>
  );

  switch (questionId) {
    case 'color':
      return (
        <div className="answer-grid">
          {btn('red', <><Suit suit="hearts" /><Suit suit="diamonds" /></>, t('Red'), 'tone-red', { q: 'color', color: 'red' })}
          {btn('black', <><Suit suit="spades" /><Suit suit="clubs" /></>, t('Black'), 'tone-black', { q: 'color', color: 'black' })}
        </div>
      );
    case 'higher-lower':
      return (
        <div className="answer-grid">
          {btn('higher', <Glyph name="up" />, t('Higher'), 'tone-mint', { q: 'higher-lower', dir: 'higher' })}
          {btn('lower', <Glyph name="down" />, t('Lower'), 'tone-ocean', { q: 'higher-lower', dir: 'lower' })}
        </div>
      );
    case 'inside-outside':
      return (
        <div className="answer-grid">
          {btn('inside', '→ ←', t('Inside'), 'tone-violet', { q: 'inside-outside', where: 'inside' })}
          {btn('outside', '← →', t('Outside'), 'tone-berry', { q: 'inside-outside', where: 'outside' })}
        </div>
      );
    case 'have-it':
      return (
        <div className="answer-grid">
          {btn('yes', <Glyph name="check" />, t('Yes, got it'), 'tone-mint', { q: 'have-it', has: true })}
          {btn('no', <Glyph name="wrong" />, t('Nope'), 'tone-black', { q: 'have-it', has: false })}
        </div>
      );
    default:
      return (
        <div className="answer-grid four">
          {SUITS.map((suit) =>
            btn(suit, <Suit suit={suit} />, t(SUIT_LABEL[suit]), suit === 'hearts' || suit === 'diamonds' ? 'tone-suit-red' : 'tone-suit-black', {
              q: 'suit',
              suit,
            }),
          )}
        </div>
      );
  }
}


/**
 * How long after an answer (or a flip) right or wrong shows, with its sound: the card turns first
 * and lies there on its own for a moment (the stamp's animation-delay in the CSS is the same).
 */
export const VERDICT_DELAY_MS = 650;
/** How long the verdict stays before the next player is on (the bar on the button fills meanwhile; see .bd-auto-next). */
export const AUTO_NEXT_MS = 2200;
/** The same on the ride, before the next question (.bd-auto-next.onward). */
export const ONWARD_MS = 1500;

/**
 * Right or wrong: a big stamp pops up over the table once the card has turned, and goes again. Who
 * drinks how much stands in the round's rules and on the driver's count, not here.
 */
export function Verdict({ tone, icon, title, sub }: { tone: Outcome; icon: GlyphName; title: string; sub?: string }) {
  return (
    <div className={`bd-pop ${tone}`} role="status">
      <span className="bd-pop-emoji">
        <Glyph name={icon} />
      </span>
      <span className="bd-pop-title">{title}</span>
      {sub && <span className="bd-pop-sub">{sub}</span>}
    </div>
  );
}
