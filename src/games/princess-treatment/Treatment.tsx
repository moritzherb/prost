import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { t } from '../../i18n';
import type { GameProps } from '../types';
import CardGame, { type Round } from '../vote/CardGame';
import { TREATMENTS } from './cards';
import { Head, type Royal, type Verdict } from './Heads';
import Glyph from '../../components/Glyph';
import DeckPanel, { typedCard } from '../../premium/DeckPanel';
import { Locked } from '../../premium/PremiumLock';
import { LooksButton, useMay, useStored } from '../../premium/RulesBits';
import { PACKS } from './packs';
import { allowedPrincess, cardsOf, cleanPrincess, VERDICT_ICONS, type PrincessSetup, type VerdictLook, type Verdicts } from './premium';

/** The card's treatment: a Princess one (something done for her) or a King one (for him). */
const royal = (round: Round): Royal => (round.who === 'king' ? 'king' : 'princess');
const label = (v: Verdict) => (v === 'bare' ? t('Bare Minimum') : v === 'king' ? t('King Treatment') : t('Princess Treatment'));
const DECK_FEATURES = { packs: 'princess-treatment.packs', cards: 'princess-treatment.cards', filters: 'princess-treatment.filters', presets: 'princess-treatment.presets' } as const;
const example = (): Verdicts => ({ left: { label: t('Red Flag'), color: '#e5484d', icon: 'wrong' }, right: { label: t('Green Flag'), color: '#30a46c', icon: 'check' } });
/** A verdict of your own's name, as this app may show it. */
const named = (v: VerdictLook) => typedCard(v.label);

export default function Treatment(props: GameProps) {
  const may = useMay();
  const [setup, setStored] = useStored<PrincessSetup>('princess-treatment:setup', cleanPrincess);
  // A preset sets the verdicts and then the deck in one go: each builds on the one before.
  const latest = useRef(setup);
  latest.current = setup;
  const setSetup = (s: PrincessSetup) => {
    latest.current = s;
    setStored(s);
  };
  // The verdicts of the game in play: fixed when it starts (Premium checked then).
  const verdicts = useRef<Verdicts | null>(null);
  const v = () => verdicts.current;
  const ownLabel = (x: Verdict) => (v() ? named(x === 'bare' ? v()!.left : v()!.right) : label(x));

  // The card, the buttons and the summary read the verdicts from the ref: made once, so they
  // keep their identity (a new component each render would restart the card's animation).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const parts = useMemo(() => ({ Card, Choice, Summary }), []);

  function Card({ round }: { round: Round }) {
    const own = v();
    return (
      <div className={`vt-card ph-card ${royal(round)}`}>
        <span className="vt-card-title">
          {own ? t('{a} or {b}?', { a: named(own.left), b: named(own.right) }) : royal(round) === 'king' ? t('Bare Minimum or King Treatment?') : t('Bare Minimum or Princess Treatment?')}
        </span>
        <span className="vt-card-text">{round.custom ? typedCard(round.text) : t(round.text)}</span>
      </div>
    );
  }

  /** One tap for the whole table: the left verdict (bare minimum) or the right one (the treatment). */
  function Choice({ round, chosen, choose }: { round: Round; chosen: Verdict | null; choose: (x: Verdict) => void }) {
    const own = v();
    return (
      <div className={`ph-choices${own ? ' own' : ''}`}>
        {own ? (
          (['bare', royal(round)] as Verdict[]).map((x) => {
            const look = x === 'bare' ? own.left : own.right;
            return (
              <button key={x} type="button" className={`ph-own${chosen === x ? ' chosen' : chosen ? ' other' : ''}`} style={{ '--verdict': look.color } as CSSProperties} onClick={() => choose(x)}>
                <Glyph name={look.icon} />
                <span>{named(look)}</span>
              </button>
            );
          })
        ) : (
          <>
            <Head who="bare" label={t('Bare Minimum')} chosen={chosen} onPick={choose} />
            <Head who={royal(round)} label={label(royal(round))} chosen={chosen} onPick={choose} />
          </>
        )}
        {chosen && (
          <span key={chosen} className="ph-verdict" aria-live="polite">
            {ownLabel(chosen)}!
          </span>
        )}
      </div>
    );
  }

  /** How the cards went: the left verdict against the right one(s). */
  function Summary({ picks, mode }: { picks: Verdict[]; mode: string }) {
    const own = v();
    const sides: Verdict[] = own ? ['bare', 'princess'] : ['bare', ...(mode === 'king' ? [] : ['princess' as const]), ...(mode === 'princess' ? [] : ['king' as const])];
    // Verdicts of your own: both treatments count for the right one.
    const count = (x: Verdict) => (own && x !== 'bare' ? picks.filter((p) => p !== 'bare').length : picks.filter((p) => p === x).length);
    return (
      <div className="ph-summary">
        {sides.map((x) => (
          <div key={x} className={`ph-summary-side ${x}`}>
            <span className="ph-summary-n">{count(x)}</span>
            <span className="ph-summary-label">{ownLabel(x)}</span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <CardGame<Verdict>
      {...props}
      game="princess-treatment"
      cards={TREATMENTS}
      draw={() => {
        const live = allowedPrincess(cleanPrincess(setup), may);
        verdicts.current = live.verdicts;
        return cardsOf(live);
      }}
      modes={[
        { id: 'princess', icon: 'crown', label: t('Princess') },
        { id: 'king', icon: 'king', label: t('King') },
        { id: 'mixed', label: t('Mixed'), mixed: true },
      ]}
      modeTitle={t('Whose treatment?')}
      intro={t('A card shows something someone does for you. Just the Bare Minimum, or real Princess (or King) Treatment? Talk it over, one tap settles it.')}
      Card={parts.Card}
      Choice={parts.Choice}
      Summary={parts.Summary}
      setup={
        <>
          <section className="section">
            <h3 className="section-title">{t('Your own verdicts')}</h3>
            {may('princess-treatment.verdicts') ? (
              <VerdictEditor value={setup.verdicts} onChange={(verdicts) => setSetup({ ...setup, verdicts })} />
            ) : (
              <Locked feature="princess-treatment.verdicts" locked className="preset-locked">
                <span className="preset-locked-title">{t('Green Flag or Red Flag, 10/10 or Dealbreaker…')}</span>
              </Locked>
            )}
          </section>
          <DeckPanel
            game="princess-treatment"
            noCategories
            packs={PACKS}
            deck={setup.deck}
            presetId={setup.id}
            features={DECK_FEATURES}
            onChange={(deck, id) => setSetup({ ...latest.current, deck, id })}
            // Cards and verdicts are saved and shared together.
            extra={{ value: setup.verdicts, clean: (raw) => cleanPrincess({ verdicts: raw }).verdicts, apply: (v) => setSetup({ ...latest.current, verdicts: v as Verdicts | null }) }}
          />
          <LooksButton categories={['talk-card', 'table']} />
        </>
      }
    />
  );
}

const COLORS = ['#e5484d', '#30a46c', '#f5a524', '#3e63dd', '#8e4ec6', '#d6409f', '#151612', '#0d9488'];

/** The pair of verdicts: off (the classic heads), or two of your own, each with a label, a colour and an icon. */
function VerdictEditor({ value, onChange }: { value: Verdicts | null; onChange: (v: Verdicts | null) => void }) {
  const [draft, setDraft] = useState<Verdicts>(() => value ?? example());
  // Only a complete pair is played: while a label is blank, the last complete one stays in play.
  const valid = (v: Verdicts) => !!v.left.label.trim() && !!v.right.label.trim();
  const set = (side: 'left' | 'right', x: Partial<VerdictLook>) => {
    const next = { ...draft, [side]: { ...draft[side], ...x } };
    setDraft(next);
    if (value && valid(next)) onChange(next);
  };
  return (
    <>
      <div className="settings-list">
        <button type="button" role="switch" aria-checked={!!value} disabled={!value && !valid(draft)} className={`setting-row${value ? ' on' : ''}`} onClick={() => onChange(value ? null : draft)}>
          <span className="setting-text">
            <span className="setting-label">{t('Play with these verdicts')}</span>
            <span className="setting-hint">{t('Off: Bare Minimum or Treatment, as always.')}</span>
          </span>
          <span className="switch">
            <span className="switch-knob" />
          </span>
        </button>
      </div>
      {(['left', 'right'] as const).map((side) => (
        <div key={side} className="panel kl-own">
          <input className="friends-input preset-input" value={draft[side].label} maxLength={20} placeholder={side === 'left' ? t('Left, e.g. Red Flag') : t('Right, e.g. Green Flag')} aria-label={side === 'left' ? t('Left verdict') : t('Right verdict')} onChange={(e) => set(side, { label: e.target.value })} />
          <div className="kl-own-icons" role="radiogroup" aria-label={t('Colour')}>
            {COLORS.map((c, i) => (
              <button key={c} type="button" role="radio" aria-checked={draft[side].color === c} aria-label={t('Colour {n}', { n: i + 1 })} className={`nf-pill sm verdict-color${draft[side].color === c ? ' on' : ''}`} style={{ '--verdict': c } as CSSProperties} onClick={() => set(side, { color: c })} />
            ))}
          </div>
          <div className="kl-own-icons" role="radiogroup" aria-label={t('Icon')}>
            {VERDICT_ICONS.map((icon, i) => (
              <button key={icon} type="button" role="radio" aria-checked={draft[side].icon === icon} aria-label={t('Icon {n}', { n: i + 1 })} className={`nf-pill sm${draft[side].icon === icon ? ' on' : ''}`} onClick={() => set(side, { icon })}>
                <Glyph name={icon} />
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
