import PlayingCard, { CardFace } from '../../components/PlayingCard';
import SuitIcon from '../../components/Suit';
import { t } from '../../i18n';
import { SUIT_NAME, type Suit } from '../../lib/cards';
import { RACE_FIGURES } from '../../premium/cosmetics';
import RaceFigure from './RaceFigures';

const RED = (s: Suit) => s === 'hearts' || s === 'diamonds';

/** One racer in its lane: the picked figure (horse, car, dog) in its suit, or the classic Ace. */
export function Racer({ suit, look }: { suit: Suit; look: string }) {
  if (!RACE_FIGURES[look]) return <CardFace card={{ value: 14, suit }} />;
  return (
    <span className={`hs-fig${RED(suit) ? ' red' : ''}`} data-figure={look}>
      <RaceFigure kind={look} suit={suit} />
      <span className="hs-fig-suit">
        <SuitIcon suit={suit} />
      </span>
    </span>
  );
}

/** The winner on the result screen, in the same look as the race. */
export function Winner({ suit, look }: { suit: Suit; look: string }) {
  if (!RACE_FIGURES[look]) return <PlayingCard card={{ value: 14, suit }} size="xl" />;
  return (
    <span className="hs-finish-fig" role="img" aria-label={t(SUIT_NAME[suit])}>
      <Racer suit={suit} look={look} />
    </span>
  );
}
