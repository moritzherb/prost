import { useState } from 'react';
import BigButton from '../../components/BigButton';
import Glyph from '../../components/Glyph';
import Sheet from '../../components/Sheet';
import Stepper from '../../components/Stepper';
import { t } from '../../i18n';
import { userText } from '../../i18n/store';
import { rankLabel } from '../../lib/cards';
import { storeSafe } from '../../lib/native';
import { unlocked, type FeatureId } from '../../premium/catalog';
import Collection, { LooksRow } from '../../premium/Collection';
import { Locked } from '../../premium/PremiumLock';
import PresetShelf from '../../premium/PresetShelf';
import { savePreset, type Preset } from '../../premium/presets';
import { useEntitlements } from '../../premium/store';
import { CLASSIC_COUNTS, cleanDeck, cleanRules, DECK_LIMITS, VALUES, type CustomRules } from './premium';
import { CARD_RULES, KING } from './rules';

/** What the group picked before the first card: rules and deck (Premium), and which presets they came from. */
export interface KcSetup {
  rules: CustomRules;
  deck: Record<number, number>;
  rulesId?: string;
  deckId?: string;
}

const isObject = (raw: unknown) => !!raw && typeof raw === 'object' && !Array.isArray(raw);
/** Rules as this app may show and edit them: a friend's text that the store app can't show is replaced on loading. */
const safeRules = (r: CustomRules): CustomRules => Object.fromEntries(Object.entries(r).map(([v, x]) => [v, { title: typed(x.title), text: typed(x.text) }]));
const RULES_SPEC = { game: 'kings-cup', kind: 'rules', data: (raw: unknown) => (isObject(raw) ? safeRules(cleanRules(raw)) : null) };
const DECK_SPEC = { game: 'kings-cup', kind: 'deck', data: cleanDeck };
const newId = (kind: string) => `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** A rule someone typed, as this app may show it (a friend's code can carry anything). */
export const typed = (text: string) => userText(text, t('House rule'), storeSafe);

/**
 * Kings Cup's house rules, before the first card: a rule of your own for any value, your own deck,
 * presets of both, and the card looks. Rules and deck are Premium; free players see them locked.
 */
export default function HouseRules({ open, onClose, onCancel, setup, onChange }: {
  open: boolean;
  /** Save: keep the changes. */
  onClose: () => void;
  /** Cancel: put back the setup as it was when the sheet opened. */
  onCancel: () => void;
  setup: KcSetup;
  onChange: (s: KcSetup) => void;
}) {
  const owned = useEntitlements();
  const may = (id: FeatureId) => unlocked(id, owned);
  const [editing, setEditing] = useState<number | null>(null);
  const [looks, setLooks] = useState(false);
  // A saved rule set or deck being changed (its pen): the rows above change it, Save writes it back,
  // Cancel puts back what it was.
  const [changing, setChanging] = useState<{ kind: 'rules' | 'deck'; preset: Preset<CustomRules> | Preset<Record<number, number>> } | null>(null);
  const saveChange = () => {
    if (!changing) return;
    const { kind, preset } = changing;
    const data = kind === 'rules' ? cleanRules(setup.rules) : cleanDeck(setup.deck);
    if (!data || !savePreset({ ...preset, data, updatedAt: Date.now() })) return;
    onChange(kind === 'rules' ? { ...setup, rulesId: preset.id } : { ...setup, deckId: preset.id });
    setChanging(null);
  };
  const cancelChange = () => {
    if (!changing) return;
    const { kind, preset } = changing;
    onChange(kind === 'rules' ? { ...setup, rules: preset.data as CustomRules, rulesId: preset.id } : { ...setup, deck: preset.data as Record<number, number>, deckId: preset.id });
    setChanging(null);
  };
  const changeBar = (kind: 'rules' | 'deck') =>
    changing?.kind === kind && (
      <div className="panel kc-changing" role="group" aria-label={t('Changing “{name}”', { name: changing.preset.name })}>
        <p className="kc-changing-text">{t('Changing “{name}”', { name: changing.preset.name })}</p>
        <div className="preset-actions">
          <BigButton disabled={kind === 'deck' && !deckOk} onClick={saveChange}>
            {t('Save changes')}
          </BigButton>
          <BigButton variant="glass" onClick={cancelChange}>
            {t('Cancel')}
          </BigButton>
        </div>
      </div>
    );
  const total = VALUES.reduce((s, v) => s + (setup.deck[v] ?? 0), 0);
  const deckOk = cleanDeck(setup.deck) != null;

  const setRule = (v: number, part: 'title' | 'text', value: string) => {
    const now = setup.rules[v] ?? { title: '', text: '' };
    onChange({ ...setup, rulesId: undefined, rules: { ...setup.rules, [v]: { ...now, [part]: value } } });
  };
  const classicRule = (v: number) => {
    const rules = { ...setup.rules };
    delete rules[v];
    onChange({ ...setup, rulesId: undefined, rules });
    setEditing(null);
  };

  return (
    <Sheet
      open={open}
      onClose={() => (setChanging(null), setEditing(null), onCancel())}
      action={<BigButton onClick={() => {
        // Saved halfway through changing a saved one: the changes count for this game, the saved one stays as it was.
        if (changing) {
          const same = JSON.stringify(changing.kind === 'rules' ? setup.rules : setup.deck) === JSON.stringify(changing.preset.data);
          if (!same) onChange(changing.kind === 'rules' ? { ...setup, rulesId: undefined } : { ...setup, deckId: undefined });
          setChanging(null);
        }
        onClose();
      }}>{t('Save')}</BigButton>}
      title={t('Rules & deck')}
      closeLabel={t('Cancel')}
    >
      <section className="section">
        <h3 className="section-title">{t('Rules')}</h3>
        {may('kings-cup.rules') ? (
          <>
            <div className="panel kc-rules">
              {VALUES.map((v) => {
                const own = setup.rules[v];
                return (
                  <div key={v} className={`kc-rule-row${own ? ' own' : ''}`}>
                    <button type="button" className="kc-rule-pick" aria-expanded={editing === v} onClick={() => setEditing(editing === v ? null : v)}>
                      <span className="kc-rule-rank">{rankLabel(v)}</span>
                      <Glyph name={CARD_RULES[v].icon} />
                      <span className="kc-rule-name">{own?.title ? typed(own.title) : t(CARD_RULES[v].title)}</span>
                      <Glyph name="pencil" />
                    </button>
                    {editing === v && (
                      <div className="kc-rule-edit">
                        <input enterKeyHint="done" className="friends-input preset-input" value={own?.title ?? ''} maxLength={30} placeholder={t(CARD_RULES[v].title)} aria-label={t('Name of the rule')} onChange={(e) => setRule(v, 'title', e.target.value)} />
                        <textarea enterKeyHint="done" className="friends-input preset-input kc-rule-text" value={own?.text ?? ''} maxLength={200} rows={3} placeholder={t(CARD_RULES[v].text)} aria-label={t('What happens')} onChange={(e) => setRule(v, 'text', e.target.value)} />
                        {(v === 8 || v === 11 || v === 12 || v === KING) && <p className="nf-opt-note on">{t('The card still does its job in the game (mate, rule, Question Master or the cup); your text is what it says.')}</p>}
                        {own && (
                          <button type="button" className="text-btn" onClick={() => classicRule(v)}>
                            {t('Back to the classic rule')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="nf-opt-note on">{t('A rule needs a name and what happens; until then the classic one is played.')}</p>
            {changeBar('rules')}
            <PresetShelf
              feature="kings-cup.rules"
              spec={RULES_SPEC}
              picked={setup.rulesId}
              title={t('Rule sets')}
              onPick={(p) => onChange({ ...setup, rules: p.data, rulesId: p.id })}
              onEdit={(p) => {
                if (p) {
                  setChanging({ kind: 'rules', preset: p });
                  return onChange({ ...setup, rules: p.data, rulesId: p.id });
                }
                const id = newId('rules');
                if (savePreset({ v: 1, id, game: 'kings-cup', kind: 'rules', name: t('Our rules'), data: cleanRules(setup.rules), updatedAt: Date.now() })) onChange({ ...setup, rulesId: id });
              }}
            />
          </>
        ) : (
          <Locked feature="kings-cup.rules" locked className="preset-locked">
            <span className="preset-locked-title">{t('Your own rule for every card')}</span>
          </Locked>
        )}
      </section>

      <section className="section" data-fold-sum={VALUES.every((v) => (setup.deck[v] ?? 0) === CLASSIC_COUNTS[v]) ? t('Classic') : t('Custom')}>
        <h3 className="section-title">{t('Deck')}</h3>
        {may('kings-cup.deck') ? (
          <>
            <div className="panel nf-opts">
              {VALUES.map((v) => (
                <Stepper
                  key={v}
                  label={rankLabel(v)}
                  value={setup.deck[v] ?? 0}
                  min={v === KING ? DECK_LIMITS.kings.min : 0}
                  max={v === KING ? DECK_LIMITS.kings.max : DECK_LIMITS.perValue}
                  name={String}
                  onChange={(n) => onChange({ ...setup, deckId: undefined, deck: { ...setup.deck, [v]: n } })}
                />
              ))}
            </div>
            <p className={`nf-opt-note on${deckOk ? '' : ' bad'}`} role={deckOk ? undefined : 'alert'}>
              {deckOk ? t('{n} cards, {k} Kings. The last King drawn ends the cup.', { n: total, k: setup.deck[KING] ?? 0 }) : t('A deck has {min} to {max} cards ({n} now).', { min: DECK_LIMITS.min, max: DECK_LIMITS.max, n: total })}
            </p>
            <button type="button" className="text-btn" onClick={() => onChange({ ...setup, deck: CLASSIC_COUNTS, deckId: undefined })}>
              {t('Back to the classic deck')}
            </button>
            {changeBar('deck')}
            <PresetShelf
              feature="kings-cup.deck"
              spec={DECK_SPEC}
              picked={setup.deckId}
              title={t('Decks')}
              onPick={(p) => onChange({ ...setup, deck: p.data, deckId: p.id })}
              onEdit={(p) => {
                if (p) {
                  setChanging({ kind: 'deck', preset: p });
                  return onChange({ ...setup, deck: p.data, deckId: p.id });
                }
                const deck = cleanDeck(setup.deck);
                const id = newId('deck');
                if (deck && savePreset({ v: 1, id, game: 'kings-cup', kind: 'deck', name: t('Our deck'), data: deck, updatedAt: Date.now() })) onChange({ ...setup, deckId: id });
              }}
            />
          </>
        ) : (
          <Locked feature="kings-cup.deck" locked className="preset-locked">
            <span className="preset-locked-title">{t('Which cards, how many of each')}</span>
          </Locked>
        )}
      </section>

      <LooksRow categories={['card-back', 'reveal', 'table']} title={t('Cards & table')} onClick={() => setLooks(true)} />
      <Collection open={looks} onClose={() => setLooks(false)} categories={['card-back', 'reveal', 'table']} title={t('Cards & table')} />
    </Sheet>
  );
}
