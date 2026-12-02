import Stepper from '../../components/Stepper';
import { t } from '../../i18n';
import { Locked } from '../../premium/PremiumLock';
import { LooksButton, ModeSeg, RulesBlock, setupCleaner, TourSeg, useMay, type Setup } from '../../premium/RulesBits';
import { COLOR_NAME } from './ColorClash';
import { COLORS, deckFrom, type Color } from './logic';
import { CLASSIC_DECK, cleanClash, DECK_LIMITS, type ClashRules, type DeckSpec } from './premium';

export type ClashSetup = Setup<ClashRules>;
export const cleanSetup = setupCleaner(cleanClash);
const SPEC = { game: 'color-clash', kind: 'rules', data: (raw: unknown) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? cleanClash(raw) : null) };

/** Color Clash's rules before a game: mode, Dazwischen werfen, a deck of your own, presets, tournament, looks. */
export default function RulesPanel({ setup, onChange }: { setup: ClashSetup; onChange: (s: ClashSetup) => void }) {
  const may = useMay();
  const r = setup.rules;
  const set = (x: Partial<ClashRules>) => onChange({ ...setup, id: undefined, rules: { ...r, ...x } });
  const deck = r.deck ?? CLASSIC_DECK;
  const setDeck = (x: Partial<DeckSpec>) => set({ deck: { ...deck, ...x } });
  const toggleColor = (c: Color) => {
    const colors = deck.colors.includes(c) ? deck.colors.filter((x) => x !== c) : COLORS.filter((x) => x === c || deck.colors.includes(x));
    if (colors.length >= 2) setDeck({ colors });
  };
  const mode = may('color-clash.modes') ? r.mode : 'classic';
  const size = deckFrom(deck).length;
  return (
    <>
      <section className="section">
        <h3 className="section-title">{t('Mode')}</h3>
        <ModeSeg
          value={mode}
          feature="color-clash.modes"
          modes={[
            { id: 'classic', name: t('Classic') },
            { id: 'chaos', name: t('Chaos') },
            { id: 'reverse', name: t('Reverse') },
          ]}
          onPick={(m) => set({ mode: m })}
        />
        <p className="nf-opt-note on">
          {mode === 'chaos'
            ? t('+2 and +4 answer each other: pass a +4 on with a +2, and the other way round.')
            : mode === 'reverse'
              ? t('Play starts the other way round, and the next number down goes on in any colour (a 5 on a 6).')
              : t('The classic rules.')}
        </p>
        {may('color-clash.jump-in') ? (
          <div className="settings-list">
            <button type="button" role="switch" aria-checked={r.jumpIn} className={`setting-row${r.jumpIn ? ' on' : ''}`} onClick={() => set({ jumpIn: !r.jumpIn })}>
              <span className="setting-text">
                <span className="setting-label">{t('Dazwischen werfen')}</span>
                <span className="setting-hint">{t('The very same card as the one just played (same colour and number, or the same action) may be thrown in out of turn. Play goes on from whoever threw it.')}</span>
              </span>
              <span className="switch">
                <span className="switch-knob" />
              </span>
            </button>
          </div>
        ) : (
          <Locked feature="color-clash.jump-in" locked className="preset-locked">
            <span className="preset-locked-title">{t('Dazwischen werfen')}</span>
          </Locked>
        )}
      </section>

      <RulesBlock title={t('Deck')} feature="color-clash.deck" locked={t('Colours and how many of each card')} spec={SPEC} picked={setup.id} current={r} tour={setup.tour} onPick={(rules, id, tour) => onChange({ ...setup, rules, id, tour: tour ?? setup.tour })}>
        <div className="panel nf-opts no-rounds">
          <div className="nf-opt wrap" role="group" aria-label={t('Colours')}>
            <span className="nf-opt-label">{t('Colours')}</span>
            {COLORS.map((c) => (
              <button key={c} type="button" aria-pressed={deck.colors.includes(c)} className={`nf-pill sm${deck.colors.includes(c) ? ' on' : ''}`} onClick={() => toggleColor(c)}>
                {t(COLOR_NAME[c])}
              </button>
            ))}
          </div>
          <Stepper label={t('0s per colour')} value={deck.zero} min={0} max={DECK_LIMITS.zero} name={String} onChange={(zero) => setDeck({ zero })} />
          <Stepper label={t('Each of 1–9 per colour')} value={deck.numbers} min={1} max={DECK_LIMITS.numbers} name={String} onChange={(numbers) => setDeck({ numbers })} />
          <Stepper label={t('Blocks per colour')} value={deck.block} min={0} max={DECK_LIMITS.action} name={String} onChange={(block) => setDeck({ block })} />
          <Stepper label={t('Turnarounds per colour')} value={deck.turnaround} min={0} max={DECK_LIMITS.action} name={String} onChange={(turnaround) => setDeck({ turnaround })} />
          <Stepper label={t('+2 per colour')} value={deck.burden} min={0} max={DECK_LIMITS.action} name={String} onChange={(burden) => setDeck({ burden })} />
          <Stepper label={t('Choose colour')} value={deck.spectrum} min={0} max={DECK_LIMITS.universal} name={String} onChange={(spectrum) => setDeck({ spectrum })} />
          <Stepper label={t('+4')} value={deck.overload} min={0} max={DECK_LIMITS.universal} name={String} onChange={(overload) => setDeck({ overload })} />
        </div>
        <p className="nf-opt-note on">{t('{n} cards. If that’s too few for the table (7 each and 20 to draw), the classic deck is played.', { n: size })}</p>
        <button type="button" className="text-btn" onClick={() => onChange({ ...setup, id: undefined, rules: { ...r, deck: null } })}>
          {t('Back to the classic deck')}
        </button>
      </RulesBlock>

      <section className="section">
        <TourSeg value={may('color-clash.tournament') ? setup.tour : 0} feature="color-clash.tournament" unit="games" onPick={(tour) => onChange({ ...setup, tour })} />
        <LooksButton categories={['table']} />
      </section>
    </>
  );
}

