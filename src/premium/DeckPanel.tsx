import { t } from '../i18n';
import type { FeatureId } from './catalog';
import { CLASSIC, classicOnly, cleanDeck, type Deck, type Pack } from './deck';
import { Locked } from './PremiumLock';
import PresetShelf from './PresetShelf';
import { savePreset } from './presets';
import { useMay } from './RulesBits';

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export interface DeckFeatures {
  packs: FeatureId;
  filters: FeatureId;
  /** Saved and shared decks. Left out where the deck can't be made your own (Princess Treatment, 10/10). */
  presets?: FeatureId;
}

/**
 * The deck of a talking game: packs (the classic one free), packs to turn off, and presets of the
 * whole deck. Each part locked on its own for free players.
 */
export default function DeckPanel({
  game,
  packs,
  deck,
  presetId,
  features,
  onChange,
  noCategories,
}: {
  game: string;
  packs: readonly Pack[];
  deck: Deck;
  presetId?: string;
  features: DeckFeatures;
  onChange: (d: Deck, presetId?: string) => void;
  /** No on/off list of categories: the packs already say which cards are in. */
  noCategories?: boolean;
}) {
  const may = useMay();
  const set = (d: Partial<Deck>) => onChange({ ...deck, ...d });
  const togglePack = (id: string) => {
    const on = deck.packs.includes(id) ? deck.packs.filter((x) => x !== id) : [...deck.packs, id];
    set({ packs: packs.filter((p) => on.includes(p.id)).map((p) => p.id) });
  };
  const toggleOff = (cat: string) => set({ off: deck.off.includes(cat) ? deck.off.filter((x) => x !== cat) : [...deck.off, cat] });
  const spec = { game, kind: 'deck', data: (raw: unknown) => (!raw || typeof raw !== 'object' || Array.isArray(raw) ? null : cleanDeck(raw, packs)) };
  const cats = packs.filter((p) => deck.packs.includes(p.id)).map((p) => ({ id: p.id, name: t(p.name) }));
  const isClassic = deck.packs.join() === CLASSIC && !deck.off.includes(CLASSIC);

  return (
    <>
      <section className="section">
        <h3 className="section-title">{t('Card packs')}</h3>
        <div className="panel settings-list">
          {packs.map((p) => {
            const on = deck.packs.includes(p.id);
            // The free pack is always in play without Premium: its switch only works with it.
            return p.free || may(features.packs) ? (
              <button key={p.id} type="button" role="switch" aria-checked={on} disabled={p.free && !may(features.packs)} className={`setting-row${on ? ' on' : ''}`} onClick={() => togglePack(p.id)}>
                <span className="setting-text">
                  <span className="setting-label">{t(p.name)}</span>
                  <span className="setting-hint">{t('{n} cards', { n: p.count ?? p.cards.length })}</span>
                </span>
                <span className="switch">
                  <span className="switch-knob" />
                </span>
              </button>
            ) : (
              <Locked key={p.id} feature={features.packs} locked className="setting-row" label={t(p.name)}>
                <span className="setting-text">
                  <span className="setting-label">{t(p.name)}</span>
                  <span className="setting-hint">{t('{n} cards', { n: p.count ?? p.cards.length })}</span>
                </span>
              </Locked>
            );
          })}
        </div>
      </section>

      {!noCategories && (
      <section className="section">
        <h3 className="section-title">{t('Categories')}</h3>
        {may(features.filters) ? (
          <div className="nf-opt wrap" role="group" aria-label={t('Categories')}>
            {cats.map((c) => (
              <button key={c.id} type="button" aria-pressed={!deck.off.includes(c.id)} className={`nf-pill sm${deck.off.includes(c.id) ? '' : ' on'}`} onClick={() => toggleOff(c.id)}>
                {c.name}
              </button>
            ))}
          </div>
        ) : (
          <Locked feature={features.filters} locked className="preset-locked">
            <span className="preset-locked-title">{t('Turn categories on and off')}</span>
          </Locked>
        )}
      </section>
      )}

      <section className="section">
        {!features.presets ? null : may(features.presets) ? (
          <PresetShelf
            feature={features.presets}
            spec={spec}
            picked={presetId}
            title={t('Decks')}
            onPick={(p) => onChange(p.data, p.id)}
            onEdit={(p) => {
              if (p) return onChange(p.data, p.id);
              const id = `deck-${newId()}`;
              if (savePreset({ v: 1, id, game, kind: 'deck', name: t('Our deck'), data: deck, updatedAt: Date.now() })) onChange(deck, id);
            }}
          />
        ) : (
          <Locked feature={features.presets} locked className="preset-locked">
            <span className="preset-locked-title">{t('Save and share your decks')}</span>
          </Locked>
        )}
        {may(features.packs) && !isClassic && (
          <button type="button" className="text-btn" onClick={() => onChange(classicOnly(deck))}>
            {t('Back to the classic cards')}
          </button>
        )}
      </section>

    </>
  );
}
