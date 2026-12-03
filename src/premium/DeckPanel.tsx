import { useState } from 'react';
import BigButton from '../components/BigButton';
import Sheet from '../components/Sheet';
import { t } from '../i18n';
import { userText } from '../i18n/store';
import { storeSafe } from '../lib/native';
import type { FeatureId } from './catalog';
import { catKey, classicOnly, cleanDeck, customCats, LIMITS, type CustomCard, type Deck, type Pack } from './deck';
import { Locked } from './PremiumLock';
import PresetShelf from './PresetShelf';
import { savePreset } from './presets';
import { useMay } from './RulesBits';

/** Text someone typed, as this app may show it (a friend's code can carry anything); `neutral` in its place otherwise. */
export const typedCard = (text: string, neutral = t('A card of your own')) => userText(text, neutral, storeSafe);
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export interface DeckFeatures {
  packs: FeatureId;
  cards: FeatureId;
  filters: FeatureId;
  presets: FeatureId;
}

/**
 * The deck of a talking game: packs (the classic one free), cards of your own with a category,
 * categories to turn off, and presets of the whole deck. Each part locked on its own for free players.
 */
export default function DeckPanel({
  game,
  packs,
  deck,
  presetId,
  features,
  onChange,
  extra,
  noCategories,
}: {
  game: string;
  packs: readonly Pack[];
  deck: Deck;
  presetId?: string;
  features: DeckFeatures;
  onChange: (d: Deck, presetId?: string) => void;
  /** More of the game's settings saved and shared with the deck (e.g. verdicts): its value, its check, and how to apply a loaded one. */
  extra?: { value: unknown; clean: (raw: unknown) => unknown; apply: (v: unknown) => void };
  /** No on/off list of categories: the packs already say which cards are in. */
  noCategories?: boolean;
}) {
  const may = useMay();
  const [editing, setEditing] = useState<CustomCard | null>(null);
  const set = (d: Partial<Deck>) => onChange({ ...deck, ...d });
  const togglePack = (id: string) => {
    const on = deck.packs.includes(id) ? deck.packs.filter((x) => x !== id) : [...deck.packs, id];
    set({ packs: packs.filter((p) => on.includes(p.id)).map((p) => p.id) });
  };
  const toggleOff = (cat: string) => set({ off: deck.off.includes(cat) ? deck.off.filter((x) => x !== cat) : [...deck.off, cat] });
  // A friend's text that the store app can't show is replaced as it is loaded.
  const spec = {
    game,
    kind: 'deck',
    data: (raw: unknown) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      const d = cleanDeck(raw, packs);
      const safe = { ...d, custom: d.custom.map((c) => ({ ...c, text: typedCard(c.text), cat: c.cat && typedCard(c.cat, t('Category')) })) };
      return extra ? { ...safe, extra: extra.clean((raw as { extra?: unknown }).extra) } : safe;
    },
  };
  const cats = [...packs.filter((p) => deck.packs.includes(p.id)).map((p) => ({ id: p.id, name: t(p.name) })), ...customCats(deck).map((c) => ({ id: catKey(c), name: c ? typedCard(c, t('Category')) : t('No category') }))];
  const pick = (d: Deck & { extra?: unknown }, id?: string) => {
    if (extra && 'extra' in d) extra.apply(d.extra);
    const { extra: _x, ...only } = d;
    onChange(only, id);
  };
  const isClassic = JSON.stringify(deck) === JSON.stringify(classicOnly(deck));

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

      <section className="section">
        <h3 className="section-title">{t('Cards of your own ({n} of {max})', { n: deck.custom.length, max: LIMITS.custom })}</h3>
        {may(features.cards) ? (
          <>
            {deck.custom.length > 0 && (
              <div className="preset-list">
                {deck.custom.map((c) => (
                  <div key={c.id} className="preset-row">
                    <button type="button" className="preset-pick" onClick={() => setEditing(c)}>
                      {typedCard(c.text)}
                      {c.cat && <small className="deck-cat"> · {typedCard(c.cat, t('Category'))}</small>}
                    </button>
                  </div>
                ))}
              </div>
            )}
            <button type="button" className="text-btn" disabled={deck.custom.length >= LIMITS.custom} onClick={() => setEditing({ id: newId(), text: '', cat: '' })}>
              {t('Add a card')}
            </button>
          </>
        ) : (
          <Locked feature={features.cards} locked className="preset-locked">
            <span className="preset-locked-title">{t('Write your own cards, with categories')}</span>
          </Locked>
        )}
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
        {may(features.presets) ? (
          <PresetShelf
            feature={features.presets}
            spec={spec}
            picked={presetId}
            title={t('Decks')}
            onPick={(p) => pick(p.data, p.id)}
            onEdit={(p) => {
              if (p) return pick(p.data, p.id);
              const id = `deck-${newId()}`;
              if (savePreset({ v: 1, id, game, kind: 'deck', name: t('Our deck'), data: extra ? { ...deck, extra: extra.value } : deck, updatedAt: Date.now() })) onChange(deck, id);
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

      {editing && (
        <Sheet
          open
          onClose={() => setEditing(null)}
          title={deck.custom.some((c) => c.id === editing.id) ? t('Change the card') : t('New card')}
          closeLabel={t('Cancel')}
          action={
            <BigButton
              disabled={!editing.text.trim()}
              onClick={() => {
                const has = deck.custom.some((c) => c.id === editing.id);
                const card = { ...editing, text: editing.text.trim(), cat: editing.cat.trim() };
                set({ custom: has ? deck.custom.map((c) => (c.id === editing.id ? card : c)) : [...deck.custom, card] });
                setEditing(null);
              }}
            >
              {t('Save')}
            </BigButton>
          }
        >
          <div className="nf-editor">
            <textarea className="friends-input preset-input kc-rule-text" value={editing.text} maxLength={LIMITS.text} rows={3} placeholder={t('The card')} aria-label={t('The card')} onChange={(e) => setEditing({ ...editing, text: e.target.value })} />
            <input className="friends-input preset-input" value={editing.cat} maxLength={LIMITS.cat} list={`${game}-cats`} placeholder={t('Category (optional)')} aria-label={t('Category (optional)')} onChange={(e) => setEditing({ ...editing, cat: e.target.value })} />
            <datalist id={`${game}-cats`}>
              {customCats(deck).map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            {deck.custom.some((c) => c.id === editing.id) && (
              <button
                type="button"
                className="text-btn bad"
                onClick={() => {
                  set({ custom: deck.custom.filter((c) => c.id !== editing.id) });
                  setEditing(null);
                }}
              >
                {t('Delete this card')}
              </button>
            )}
          </div>
        </Sheet>
      )}
    </>
  );
}
