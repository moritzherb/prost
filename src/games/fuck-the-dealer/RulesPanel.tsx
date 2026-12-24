import BigButton from '../../components/BigButton';
import Stepper from '../../components/Stepper';
import { t } from '../../i18n';
import { rankLabel } from '../../lib/cards';
import { unlocked, type FeatureId } from '../../premium/catalog';
import { Locked } from '../../premium/PremiumLock';
import { useEntitlements } from '../../premium/store';
import { VALUES, type FtdRules } from './logic';
import { CLASSIC_FTD, LIMITS } from './premium';

/** "6 sips" or "6 points", as the game is scored. */
export const amount = (n: number, scoring: FtdRules['scoring']) =>
  scoring === 'points' ? (n === 1 ? t('1 point') : t('{n} points', { n })) : n === 1 ? t('1 sip') : t('{n} sips', { n });

const ACE_LOW = [14, ...VALUES.slice(0, -1)];
const same = (a: number[], b: number[]) => a.every((v, i) => v === b[i]);

/**
 * The host's rules before the game: the mode (Reverse Dealer, Survival) and custom rules (order of
 * the values, misses before the deck moves on, what a right guess saves, points instead of
 * sips). Premium; free players see them locked and play the classic game.
 */
export default function RulesPanel({ rules, onChange }: { rules: FtdRules; onChange: (r: FtdRules) => void }) {
  const owned = useEntitlements();
  const may = (id: FeatureId) => unlocked(id, owned);
  const set = (part: Partial<FtdRules>) => onChange({ ...rules, ...part });
  const mode = may('fuck-the-dealer.modes') ? rules.mode : 'classic';
  // Moves a value one place lower in the order (the lowest one goes to the top; the rest stay).
  const lower = (i: number) => {
    const order = [...rules.order];
    if (i === 0) order.push(order.shift()!);
    else [order[i], order[i - 1]] = [order[i - 1], order[i]];
    set({ order });
  };

  return (
    <>
      <section className="section">
        <h3 className="section-title">{t('Mode')}</h3>
        <div className="seg" role="radiogroup" aria-label={t('Mode')}>
          <button type="button" role="radio" aria-checked={mode === 'classic'} className={`seg-btn${mode === 'classic' ? ' active' : ''}`} onClick={() => set({ mode: 'classic' })}>
            <span className="seg-main">{t('Classic')}</span>
          </button>
          {(['reverse', 'survival'] as const).map((m) => {
            const name = m === 'reverse' ? t('Reverse Dealer') : t('Survival');
            return may('fuck-the-dealer.modes') ? (
              <button key={m} type="button" role="radio" aria-checked={mode === m} className={`seg-btn${mode === m ? ' active' : ''}`} onClick={() => set({ mode: m })}>
                <span className="seg-main">{name}</span>
              </button>
            ) : (
              <Locked key={m} feature="fuck-the-dealer.modes" locked radio className="seg-btn" label={name}>
                <span className="seg-main">{name}</span>
              </Locked>
            );
          })}
        </div>
        <p className="nf-opt-note on">
          {mode === 'reverse'
            ? t('Every miss puts one in the dealer’s pot, up to 10; the dealer hands the pot out when the deck moves on. Right guesses in a row move it on.')
            : mode === 'survival'
              ? t('Nobody saves anything up: a card missed twice costs the guesser a life. Out of lives, out of the game. The last one in wins.')
              : t('A right guess saves sips up for the dealer, drunk when the deck moves on.')}
        </p>
      </section>

      {may('fuck-the-dealer.rules') ? (
        <>
          <section className="section">
            <h3 className="section-title">{t('Rules')}</h3>
            <div className="panel nf-opts">
              <Stepper
                label={t('Deck moves on after')}
                value={rules.misses}
                min={LIMITS.misses.min}
                max={LIMITS.misses.max}
                name={(n) => (mode === 'reverse' ? t('{n} right', { n }) : n === 1 ? t('1 miss') : t('{n} misses', { n }))}
                onChange={(misses) => set({ misses })}
              />
              {mode === 'classic' && (
                <>
                  <Stepper label={t('Bullseye saves')} value={rules.first} min={LIMITS.first.min} max={LIMITS.first.max} name={(n) => amount(n, rules.scoring)} onChange={(first) => set({ first })} />
                  <Stepper label={t('Second try saves')} value={rules.second} min={LIMITS.second.min} max={LIMITS.second.max} name={(n) => amount(n, rules.scoring)} onChange={(second) => set({ second })} />
                </>
              )}
              <div className="nf-opt" role="radiogroup" aria-label={t('Playing for')}>
                <span className="nf-opt-label">{t('Playing for')}</span>
                {(['sips', 'points'] as const).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={rules.scoring === k} className={`nf-pill${rules.scoring === k ? ' on' : ''}`} onClick={() => set({ scoring: k })}>
                    {k === 'sips' ? t('Sips') : t('Points')}
                  </button>
                ))}
              </div>
            </div>
            {rules.scoring === 'points' && <p className="nf-opt-note on">{t('Points instead of sips: nobody has to drink. The fewest points win.')}</p>}
          </section>

          <section className="section">
            <h3 className="section-title">{t('Order, low to high')}</h3>
            <div className="ftd-order" aria-label={t('Order, low to high')}>
              {rules.order.map((v, i) => (
                <button key={v} type="button" className="nf-pill sm" aria-label={t('Move {rank} one lower', { rank: rankLabel(v) })} onClick={() => lower(i)}>
                  {rankLabel(v)}
                </button>
              ))}
            </div>
            <p className="nf-opt-note on">{t('Tap a value to move it one place lower. “Higher” and “lower” follow this order.')}</p>
            <div className="preset-actions">
              <BigButton variant="glass" disabled={same(rules.order, VALUES)} onClick={() => set({ order: VALUES })}>
                {t('Ace high')}
              </BigButton>
              <BigButton variant="glass" disabled={same(rules.order, ACE_LOW)} onClick={() => set({ order: ACE_LOW })}>
                {t('Ace low')}
              </BigButton>
            </div>
          </section>

          <section className="section">
            <button type="button" className="text-btn" onClick={() => onChange({ ...CLASSIC_FTD, mode: rules.mode })}>
              {t('Back to the classic rules')}
            </button>
          </section>
        </>
      ) : (
        <section className="section">
          <h3 className="section-title">{t('Rules')}</h3>
          <Locked feature="fuck-the-dealer.rules" locked className="preset-locked">
            <span className="preset-locked-title">{t('Order, misses, rewards, points instead of sips')}</span>
          </Locked>
        </section>
      )}
    </>
  );
}
