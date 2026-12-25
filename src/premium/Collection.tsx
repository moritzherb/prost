import { useState, type CSSProperties, type ReactNode } from 'react';
import Sheet from '../components/Sheet';
import { t, tx } from '../i18n';
import type { FeatureId } from './catalog';
import type { Entitlement } from './entitlements';
import { BOX_WOODS, COSMETICS, DICE_LOOKS, PARTY_WORLDS, RACE_FIGURES, owns, selectCosmetic, selectedCosmetic, type Cosmetic, type CosmeticCategory } from './cosmetics';
import RaceFigure from '../games/horse-race/RaceFigures';
import Pig from '../games/schweinerei/Pigs';
import { Locked } from './PremiumLock';
import { useEntitlements } from './store';

const rgb = (c: number[]) => `rgb(${c.join(',')})`;

/** A look's little preview, as the Collection shows it. */
export const lookPreview = (c: Cosmetic) => SECTIONS[c.category].preview(c);

/** The looks a gallery lists. A shop look shows once bought; the shop is where it is for sale. */
export const galleryLooks = (cat: CosmeticCategory, owned: ReadonlySet<Entitlement>) =>
  COSMETICS.filter((c) => c.category === cat && !(c.requires?.startsWith('shop_item:') && !owns(c, owned)));

export const SECTIONS: Record<CosmeticCategory, { title: string; feature: FeatureId; preview: (c: Cosmetic) => ReactNode }> = {
  'card-back': {
    title: tx('Card backs'),
    feature: 'cosmetics.card-backs',
    preview: (c) => <span className={`cos-card cos-back-${c.id}`} aria-hidden="true" />,
  },
  box: {
    title: tx('Box'),
    feature: 'cosmetics.box',
    preview: (c) => {
      const w = BOX_WOODS[c.id];
      return <span className="cos-wood" style={{ '--frame-a': rgb(w.frame.light), '--frame-b': rgb(w.frame.dark), '--flap': rgb(w.flap.light) } as CSSProperties} aria-hidden="true" />;
    },
  },
  'party-world': {
    title: tx('Party worlds'),
    feature: 'cosmetics.party-world',
    preview: (c) => {
      const w = PARTY_WORLDS[c.id] ?? { near: '#f1ebdf', far: '#d9cdf2', water: '#5aa7e6' };
      return <span className="cos-world" style={{ '--near': w.near, '--far': w.far, '--water': w.water } as CSSProperties} aria-hidden="true" />;
    },
  },
  table: {
    title: tx('Tables'),
    feature: 'cosmetics.table',
    preview: (c) => <span className={`cos-table cos-table-${c.id}`} aria-hidden="true" />,
  },
  throw: {
    title: tx('Throw characters'),
    feature: 'cosmetics.throw',
    preview: (c) => <Pig pose="side-dot" lookId={c.id} className="cos-throw-svg" />,
  },
  wheel: {
    title: tx('Wheels'),
    feature: 'cosmetics.wheel',
    preview: (c) => <span className={`cos-wheel cos-wheel-${c.id}`} aria-hidden="true" />,
  },
  'talk-card': {
    title: tx('Card designs'),
    feature: 'cosmetics.talk-card',
    preview: (c) => <span className={`cos-talk cos-talk-${c.id}`} aria-hidden="true" />,
  },
  ttt: {
    title: tx('Board designs'),
    feature: 'cosmetics.ttt',
    preview: (c) => <span className={`cos-ttt cos-ttt-${c.id}`} aria-hidden="true" />,
  },
  fantasy: {
    title: tx('Fantasy cards'),
    feature: 'cosmetics.fantasy',
    preview: (c) => <span className={`cos-fantasy cos-fantasy-${c.id}`} aria-hidden="true" />,
  },
  quiz: {
    title: tx('Quiz designs'),
    feature: 'cosmetics.quiz',
    preview: (c) => <span className={`cos-quiz cos-quiz-${c.id}`} aria-hidden="true" />,
  },
  'race-figure': {
    title: tx('Race figures'),
    feature: 'cosmetics.race',
    preview: (c) => (RACE_FIGURES[c.id] ? <RaceFigure kind={c.id} suit="hearts" className="cos-race-pic" /> : <span className="cos-race-fig" aria-hidden="true">A</span>),
  },
  'race-track': {
    title: tx('Race tracks'),
    feature: 'cosmetics.race',
    preview: (c) => <span className={`cos-race-track cos-race-track-${c.id}`} aria-hidden="true" />,
  },
  'race-show': {
    title: tx('Commentary & celebration'),
    feature: 'cosmetics.race',
    preview: (c) => <span className={`cos-race-show cos-race-show-${c.id}`} aria-hidden="true" />,
  },
  reveal: {
    title: tx('Card reveals'),
    feature: 'cosmetics.reveal',
    preview: (c) => (
      <span className={`cos-reveal cos-reveal-${c.id}`} aria-hidden="true">
        <i />
      </span>
    ),
  },
  dice: {
    title: tx('Dice'),
    feature: 'cosmetics.dice',
    preview: (c) => {
      const d = DICE_LOOKS[c.id];
      return (
        <span className="cos-die" style={{ '--body': rgb(d.body), '--pip': rgb(d.pip) } as CSSProperties} aria-hidden="true">
          {Array.from({ length: 5 }, (_, i) => (
            <i key={i} />
          ))}
        </span>
      );
    },
  },
};

/** Looks to pick, by category: each on a little preview, the one in use marked; Premium ones locked but on show. */
export default function Collection({ open, onClose, categories, title }: { open: boolean; onClose: () => void; categories: CosmeticCategory[]; title: string }) {
  const owned = useEntitlements();
  // Re-read on every pick and every change of what's owned (an expired pick shows the free one).
  const [, setPicks] = useState(0);
  return (
    <Sheet open={open} onClose={onClose} title={title} closeLabel={t('Done')}>
      <p className="cos-lead">{t('Only the look changes, never the game.')}</p>
      {categories.map((cat) => {
        const section = SECTIONS[cat];
        const current = selectedCosmetic(cat, owned);
        return (
          <section key={cat} className="cos-section">
            {categories.length > 1 && <h3 className="section-title">{t(section.title)}</h3>}
            <div className="cos-grid" role="radiogroup" aria-label={t(section.title)}>
              {galleryLooks(cat, owned).map((c) => {
                const inner = (
                  <>
                    {section.preview(c)}
                    <span className="cos-name">{t(c.name)}</span>
                  </>
                );
                if (!owns(c, owned))
                  return (
                    <Locked key={c.id} feature={section.feature} locked radio className="cos-tile" label={t(c.name)}>
                      {inner}
                    </Locked>
                  );
                return (
                  <button key={c.id} type="button" role="radio" aria-checked={current === c.id} className={`cos-tile${current === c.id ? ' on' : ''}`} onClick={() => selectCosmetic(cat, c.id, owned) && setPicks((n) => n + 1)}>
                    {inner}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </Sheet>
  );
}

/**
 * The row in a setup that opens the looks: it names what is picked now (each look with its little
 * preview), so nobody has to open it to know how the table or the dice look.
 */
export function LooksRow({ categories, title, onClick }: { categories: CosmeticCategory[]; title: string; onClick: () => void }) {
  const owned = useEntitlements();
  return (
    <button type="button" className="looks-row" onClick={onClick} aria-label={t('Change: {title}', { title })}>
      <span className="looks-title">{title}</span>
      <span className="looks-picks">
        {categories.map((cat) => {
          const c = COSMETICS.find((x) => x.category === cat && x.id === selectedCosmetic(cat, owned));
          if (!c) return null;
          return (
            <span key={cat} className="looks-pick">
              <span className="looks-preview" aria-hidden="true">{SECTIONS[cat].preview(c)}</span>
              <span className="looks-name">{t(c.name)}</span>
            </span>
          );
        })}
      </span>
      <span className="looks-chevron" aria-hidden="true" />
    </button>
  );
}
