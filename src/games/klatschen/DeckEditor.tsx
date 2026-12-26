import { useState } from 'react';
import BigButton from '../../components/BigButton';
import Glyph from '../../components/Glyph';
import Sheet from '../../components/Sheet';
import Stepper from '../../components/Stepper';
import { t } from '../../i18n';
import { userText } from '../../i18n/store';
import { storeSafe } from '../../lib/native';
import { savePreset } from '../../premium/presets';
import { CARDS, GLASS_ID } from './cards';
import { cleanDeckConfig, ICONS, LIMITS, type CustomCard, type DeckConfig } from './premium';

/** A card someone typed, as this app may show it (a friend's code can carry anything). */
export const typed = (text: string) => userText(text, t('A card of your own'), storeSafe);

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const ORIGINAL: DeckConfig = { counts: Object.fromEntries(CARDS.map((c) => [c.id, c.count])), custom: [] };
const total = (d: DeckConfig) => Object.values(d.counts).reduce((s, n) => s + n, 0) + d.custom.reduce((s, c) => s + c.count, 0);

/**
 * Make or change a Klatschen deck: how many of each card (0 turns one off), and cards of your own
 * with a title, a text and an icon. Saved on this phone as a preset.
 */
export default function DeckEditor({ initial, onDone }: { initial: { id: string | null; name: string; deck: DeckConfig }; onDone: (saved: { id: string; deck: DeckConfig } | null) => void }) {
  const [name, setName] = useState(initial.name);
  const [d, setD] = useState<DeckConfig>(initial.deck);
  const [full, setFull] = useState(false);
  // Cards of your own need a title and a text to count (an unfinished one is dropped on saving).
  const clean = cleanDeckConfig(d);
  const n = clean ? total(clean) : total(d);
  const unfinished = d.custom.filter((c) => !c.title.trim() || !c.text.trim()).length;
  const valid = !!name.trim() && clean != null;
  const setCustom = (i: number, c: Partial<CustomCard>) => setD({ ...d, custom: d.custom.map((x, j) => (j === i ? { ...x, ...c } : x)) });

  const save = () => {
    if (!clean) return;
    const id = initial.id ?? `deck-${newId()}`;
    if (savePreset({ v: 1, id, game: 'klatschen', kind: 'deck', name, data: clean, updatedAt: Date.now() })) onDone({ id, deck: clean });
    else setFull(true);
  };

  return (
    <Sheet
      open
      tall
      onClose={() => onDone(null)}
      title={initial.id ? t('Change the deck') : t('New deck')}
      closeLabel={t('Cancel')}
      action={
        <BigButton disabled={!valid} onClick={save}>
          {t('Save')}
        </BigButton>
      }
    >
      <div className="nf-editor">
        {full && (
          <p className="paywall-status error" role="alert">
            {t('That’s the most decks this phone keeps. Delete one to save another.')}
          </p>
        )}
        <input enterKeyHint="done" className="friends-input preset-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Name')} maxLength={40} aria-label={t('Name')} />

        <h3 className="section-title">{t('The cards')}</h3>
        <div className="panel nf-opts">
          {CARDS.map((c) => (
            <Stepper
              key={c.id}
              label={t(c.title)}
              value={d.counts[c.id] ?? c.count}
              min={c.id === GLASS_ID ? 1 : 0}
              max={c.id === GLASS_ID ? 4 : LIMITS.perCard}
              name={(k) => (k ? String(k) : t('Off'))}
              onChange={(k) => setD({ ...d, counts: { ...d.counts, [c.id]: k } })}
            />
          ))}
        </div>
        <p className="nf-opt-note on">{t('The kip glass stays in, 1 to 4 times: whoever draws the last one kips the glass.')}</p>

        <h3 className="section-title">{t('Cards of your own ({n} of {max})', { n: d.custom.length, max: LIMITS.custom })}</h3>
        {d.custom.map((c, i) => (
          <div key={c.id} className="panel kl-own">
            <div className="kl-own-icons" role="radiogroup" aria-label={t('Icon')}>
              {ICONS.map((icon, k) => (
                <button key={icon} type="button" role="radio" aria-checked={c.icon === icon} aria-label={t('Icon {n}', { n: k + 1 })} className={`nf-pill sm${c.icon === icon ? ' on' : ''}`} onClick={() => setCustom(i, { icon })}>
                  <Glyph name={icon} />
                </button>
              ))}
            </div>
            <input enterKeyHint="done" className="friends-input preset-input" value={c.title} maxLength={30} placeholder={t('Title')} aria-label={t('Title')} onChange={(e) => setCustom(i, { title: e.target.value })} />
            <textarea enterKeyHint="done" className="friends-input preset-input kc-rule-text" value={c.text} maxLength={160} rows={2} placeholder={t('What to do')} aria-label={t('What to do')} onChange={(e) => setCustom(i, { text: e.target.value })} />
            <Stepper label={t('How many')} value={c.count} min={0} max={LIMITS.perCard} name={(k) => (k ? String(k) : t('Off'))} onChange={(count) => setCustom(i, { count })} />
            <button type="button" className="text-btn bad" onClick={() => setD({ ...d, custom: d.custom.filter((_, j) => j !== i) })}>
              {t('Delete this card')}
            </button>
          </div>
        ))}
        <div className="preset-actions">
          <BigButton variant="glass" disabled={d.custom.length >= LIMITS.custom} onClick={() => setD({ ...d, custom: [...d.custom, { id: newId(), title: '', text: '', icon: ICONS[0], count: 1 }] })}>
            {t('Add a card')}
          </BigButton>
          <BigButton variant="glass" onClick={() => setD(ORIGINAL)}>
            {t('Back to the original deck')}
          </BigButton>
        </div>
        <p className={`nf-opt-note on${clean ? '' : ' bad'}`} role={clean ? undefined : 'alert'}>
          {clean ? t('{n} cards in the deck.', { n }) : t('A deck has {min} to {max} cards ({n} now).', { min: LIMITS.min, max: LIMITS.max, n })}
        </p>
        {unfinished > 0 && <p className="nf-opt-note on bad">{t('A card of your own needs a title and what to do, or it isn’t saved.')}</p>}
      </div>
    </Sheet>
  );
}
