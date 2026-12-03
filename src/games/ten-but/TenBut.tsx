import { useMemo } from 'react';
import { t } from '../../i18n';
import type { GameProps } from '../types';
import CardGame, { type Mode, type Round } from '../vote/CardGame';
import { FLAWS } from './cards';
import Glyph from '../../components/Glyph';
import type { GlyphName } from '../../lib/glyphs';
import DeckPanel, { typedCard } from '../../premium/DeckPanel';
import { Locked } from '../../premium/PremiumLock';
import { LooksButton, useMay, useStored } from '../../premium/RulesBits';
import { PACKS } from './packs';
import { allowedTen, cardsOf, cleanTen, MAX_MODES, type CustomMode, type TenSetup } from './premium';

const ICON: Record<string, GlyphName> = { he: 'guys', she: 'girls' };
const DECK_FEATURES = { packs: 'ten-but.packs', cards: 'ten-but.cards', filters: 'ten-but.filters', presets: 'ten-but.presets' } as const;
const newId = () => `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** The statement, big: nothing to vote, just to talk about. A mode of your own says its own lead. */
function cardFor(modes: CustomMode[]) {
  return function Card({ round }: { round: Round }) {
    const own = modes.find((m) => m.id === round.who);
    const lead = own ? typedCard(own.lead) : round.who === 'she' ? t('She’s a 10, but …') : t('He’s a 10, but …');
    return (
      <div className={`vt-card tn-card ${round.who === 'she' ? 'she' : own ? 'own' : 'he'}`}>
        <span className="vt-card-emoji" aria-hidden="true">
          <Glyph name={ICON[round.who] ?? 'people'} />
        </span>
        <span className="vt-card-title">{lead}</span>
        <span className="vt-card-text">… {round.custom ? typedCard(round.text) : t(round.text)}</span>
      </div>
    );
  };
}

/** Modes of your own: a name for the button and the card's first words. */
function ModesEditor({ modes, onChange }: { modes: CustomMode[]; onChange: (m: CustomMode[]) => void }) {
  const set = (i: number, m: Partial<CustomMode>) => onChange(modes.map((x, j) => (j === i ? { ...x, ...m } : x)));
  return (
    <>
      {modes.map((m, i) => (
        <div key={m.id} className="panel kl-own">
          <input className="friends-input preset-input" value={m.name} maxLength={20} placeholder={t('Name, e.g. They')} aria-label={t('Name')} onChange={(e) => set(i, { name: e.target.value })} />
          <input className="friends-input preset-input" value={m.lead} maxLength={60} placeholder={t('The card starts with, e.g. They’re a 10, but …')} aria-label={t('The card starts with')} onChange={(e) => set(i, { lead: e.target.value })} />
          <button type="button" className="text-btn bad" onClick={() => onChange(modes.filter((_, j) => j !== i))}>
            {t('Delete')}
          </button>
        </div>
      ))}
      <button type="button" className="text-btn" disabled={modes.length >= MAX_MODES} onClick={() => onChange([...modes, { id: newId(), name: t('They'), lead: t('They’re a 10, but …') }])}>
        {t('Add a mode')}
      </button>
    </>
  );
}

export default function TenBut(props: GameProps) {
  const may = useMay();
  const [setup, setSetup] = useStored<TenSetup>('ten-but:setup', cleanTen);
  // What may be played right now (Premium checked again for every new game).
  const live = allowedTen(cleanTen(setup), may);
  // The cards show the saved modes' words: a card dealt in a mode of your own keeps its lead even
  // if Premium ends mid-game (only new games are checked). One component per set of modes (a new
  // one each render would restart the card's animation).
  const saved = cleanTen(setup).modes;
  const modesKey = JSON.stringify(saved);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const Card = useMemo(() => cardFor(saved), [modesKey]);
  const modes: Mode[] = [
    { id: 'he', icon: 'guys', label: t('He') },
    { id: 'she', icon: 'girls', label: t('She') },
    ...live.modes.filter((m) => m.name && m.lead).map((m) => ({ id: m.id, icon: 'people' as GlyphName, label: typedCard(m.name) })),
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
          <section className="section">
            <h3 className="section-title">{t('Your own modes')}</h3>
            {may('ten-but.modes') ? (
              <ModesEditor modes={setup.modes} onChange={(m) => setSetup({ ...setup, modes: m })} />
            ) : (
              <Locked feature="ten-but.modes" locked className="preset-locked">
                <span className="preset-locked-title">{t('Your wording, like “They’re a 10, but…”')}</span>
              </Locked>
            )}
          </section>
          <DeckPanel game="ten-but"  noCategories packs={PACKS} deck={setup.deck} presetId={setup.id} features={DECK_FEATURES} onChange={(deck, id) => setSetup({ ...setup, deck, id })} />
          <LooksButton categories={['talk-card', 'table']} />
        </>
      }
    />
  );
}
