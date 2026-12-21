import Sheet from '../../components/Sheet';
import { getLang, t, tx } from '../../i18n';
import { PIGGYBACK_ODDS, POSE_ODDS, TOUCH_ODDS, VALUE, type Pose } from './logic';
import Pig from './Pigs';

const odds = Object.fromEntries(POSE_ODDS) as Record<Pose, number>;

/** Every way the pigs can land, how often (logic.ts: measured with real pigs) and what it scores. */
const ROWS: { name: string; pose?: Pose; share: number; per: 'pig' | 'throw'; what: string }[] = [
  { name: tx('On its side'), pose: 'side', share: odds.side + odds['side-dot'], per: 'pig', what: tx('Both on the same side: 1 point. Different sides: the turn’s points are gone.') },
  { name: tx('On its back'), pose: 'back', share: odds.back, per: 'pig', what: tx('{n} points') },
  { name: tx('On its feet'), pose: 'standing', share: odds.standing, per: 'pig', what: tx('{n} points') },
  { name: tx('On its snout'), pose: 'snout', share: odds.snout, per: 'pig', what: tx('{n} points') },
  { name: tx('On its cheek'), pose: 'jowl', share: odds.jowl, per: 'pig', what: tx('{n} points') },
  { name: tx('One on top of the other'), share: PIGGYBACK_ODDS, per: 'throw', what: tx('Every point in your pen is gone, and you drink.') },
  { name: tx('Lying together, touching'), share: TOUCH_ODDS, per: 'throw', what: tx('Every point in your pen is gone.') },
];

const percent = (x: number) => `${(x * 100).toLocaleString(getLang(), { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`;

export default function PigOdds({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={t('How the pigs land')} closeLabel={t('Done')}>
      <ul className="sw-odds">
        {ROWS.map((r) => (
          <li key={r.name} className="sw-odds-row">
            <span className="sw-odds-pig" aria-hidden>
              {r.pose && <Pig pose={r.pose} />}
            </span>
            <span className="sw-odds-text">
              <span className="sw-odds-name">{t(r.name)}</span>
              <span className="sw-odds-what">{t(r.what, { n: r.pose && r.pose !== 'side' ? VALUE[r.pose as keyof typeof VALUE] : 0 })}</span>
            </span>
            <span className="sw-odds-share">
              {percent(r.share)}
              <span className="sw-odds-per">{r.per === 'pig' ? t('per pig') : t('per throw')}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="fine-print">{t('Two of the same scores four times as much (a double).')}</p>
    </Sheet>
  );
}
