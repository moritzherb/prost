import { t } from '../../i18n';
import type { GameProps } from '../types';
import CardGame, { type Round } from '../vote/CardGame';
import { TREATMENTS } from './cards';
import { Head, type Royal, type Verdict } from './Heads';
import DeckPanel from '../../premium/DeckPanel';
import { LooksButton, useMay, useStored } from '../../premium/RulesBits';
import { PACKS } from './packs';
import { allowedPrincess, cardsOf, cleanPrincess, type PrincessSetup } from './premium';

/** The card's treatment: a Princess one (something done for her) or a King one (for him). */
const royal = (round: Round): Royal => (round.who === 'king' ? 'king' : 'princess');
const label = (v: Verdict) => (v === 'bare' ? t('Bare Minimum') : v === 'king' ? t('King Treatment') : t('Princess Treatment'));
// No saved or shared decks here: nobody can write their own cards, so a deck is only packs and filters.
const DECK_FEATURES = { packs: 'princess-treatment.packs', filters: 'princess-treatment.filters' } as const;

function Card({ round }: { round: Round }) {
  return (
    <div className={`vt-card ph-card ${royal(round)}`}>
      <span className="vt-card-title">{royal(round) === 'king' ? t('Bare Minimum or King Treatment?') : t('Bare Minimum or Princess Treatment?')}</span>
      <span className="vt-card-text">{t(round.text)}</span>
    </div>
  );
}

/** One tap for the whole table: the bare minimum or the treatment. */
function Choice({ round, chosen, choose }: { round: Round; chosen: Verdict | null; choose: (x: Verdict) => void }) {
  return (
    <div className="ph-choices">
      <Head who="bare" label={t('Bare Minimum')} chosen={chosen} onPick={choose} />
      <Head who={royal(round)} label={label(royal(round))} chosen={chosen} onPick={choose} />
      {chosen && (
        <span key={chosen} className="ph-verdict" aria-live="polite">
          {label(chosen)}!
        </span>
      )}
    </div>
  );
}

/** How the cards went: the bare minimum against the treatment(s). */
function Summary({ picks, mode }: { picks: Verdict[]; mode: string }) {
  const sides: Verdict[] = ['bare', ...(mode === 'king' ? [] : ['princess' as const]), ...(mode === 'princess' ? [] : ['king' as const])];
  return (
    <div className="ph-summary">
      {sides.map((x) => (
        <div key={x} className={`ph-summary-side ${x}`}>
          <span className="ph-summary-n">{picks.filter((p) => p === x).length}</span>
          <span className="ph-summary-label">{label(x)}</span>
        </div>
      ))}
    </div>
  );
}

export default function Treatment(props: GameProps) {
  const may = useMay();
  const [setup, setSetup] = useStored<PrincessSetup>('princess-treatment:setup', cleanPrincess);
  return (
    <CardGame<Verdict>
      {...props}
      game="princess-treatment"
      cards={TREATMENTS}
      draw={() => cardsOf(allowedPrincess(cleanPrincess(setup), may))}
      modes={[
        { id: 'princess', icon: 'crown', label: t('Princess') },
        { id: 'king', icon: 'king', label: t('King') },
        { id: 'mixed', label: t('Mixed'), mixed: true },
      ]}
      modeTitle={t('Whose treatment?')}
      intro={t('A card shows something someone does for you. Just the Bare Minimum, or real Princess (or King) Treatment? Talk it over, one tap settles it.')}
      Card={Card}
      Choice={Choice}
      Summary={Summary}
      setup={
        <>
          <DeckPanel game="princess-treatment" noCategories packs={PACKS} deck={setup.deck} presetId={setup.id} features={DECK_FEATURES} onChange={(deck, id) => setSetup({ ...setup, deck, id })} />
          <LooksButton categories={['talk-card', 'table']} />
        </>
      }
    />
  );
}
