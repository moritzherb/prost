import { t } from '../../i18n';
import type { GameProps } from '../types';
import CardGame, { type Mode, type Round } from '../vote/CardGame';
import { FLAWS } from './cards';
import Glyph from '../../components/Glyph';
import type { GlyphName } from '../../lib/glyphs';
import DeckPanel from '../../premium/DeckPanel';
import { LooksButton, useMay, useStored } from '../../premium/RulesBits';
import { PACKS } from './packs';
import { allowedTen, cardsOf, cleanTen, type TenSetup } from './premium';

const ICON: Record<string, GlyphName> = { he: 'guys', she: 'girls' };
// No saved or shared decks here: nobody can write their own cards, so a deck is only packs and filters.
const DECK_FEATURES = { packs: 'ten-but.packs', filters: 'ten-but.filters' } as const;

/** The statement, big: nothing to vote, just to talk about. */
function Card({ round }: { round: Round }) {
  return (
    <div className={`vt-card tn-card ${round.who === 'she' ? 'she' : 'he'}`}>
      <span className="vt-card-emoji" aria-hidden="true">
        <Glyph name={ICON[round.who] ?? 'people'} />
      </span>
      <span className="vt-card-title">{round.who === 'she' ? t('She’s a 10, but …') : t('He’s a 10, but …')}</span>
      <span className="vt-card-text">… {t(round.text)}</span>
    </div>
  );
}

export default function TenBut(props: GameProps) {
  const may = useMay();
  const [setup, setSetup] = useStored<TenSetup>('ten-but:setup', cleanTen);
  const modes: Mode[] = [
    { id: 'he', icon: 'guys', label: t('He') },
    { id: 'she', icon: 'girls', label: t('She') },
    { id: 'mixed', label: t('Mixed'), mixed: true },
  ];
  return (
    <CardGame
      {...props}
      game="ten-but"
      cards={FLAWS}
      draw={() => cardsOf(allowedTen(cleanTen(setup), may))}
      modes={modes}
      modeTitle={t('Who’s it about?')}
      intro={t('A card says: a 10, but … Read it out and talk about it: still a 10? Then the next card.')}
      Card={Card}
      setup={
        <>
          <DeckPanel game="ten-but" noCategories packs={PACKS} deck={setup.deck} presetId={setup.id} features={DECK_FEATURES} onChange={(deck, id) => setSetup({ ...setup, deck, id })} />
          <LooksButton categories={['talk-card', 'table']} />
        </>
      }
    />
  );
}
