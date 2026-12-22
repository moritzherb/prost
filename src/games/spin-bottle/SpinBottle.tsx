import { useEffect, useRef, useState } from 'react';
import BigButton from '../../components/BigButton';
import Finished from '../../components/Finished';
import { t } from '../../i18n';
import { reducedMotion } from '../../lib/cardFly';
import { buzz, sfx } from '../../lib/fx';
import { usePersistentState } from '../../lib/storage';
import { ModeSeg, useMay, useStored } from '../../premium/RulesBits';
import { cleanBottle, newBottle, spin, type Bottle } from './logic';
import { KIND_NAME, PROMPTS } from './prompts';

/** Just spin (free, the original), or the bottle gives a question, dare or task (Premium). */
type Mode = 'spin' | 'prompts';
const cleanMode = (raw: unknown): Mode => (raw === 'prompts' ? 'prompts' : 'spin');

/** How long the bottle turns (where it stops is already drawn; this is only the show). */
const SPIN_MS = 4200;
const SPIN_MS_CALM = 700;

/** A board, a bottle and a button to spin it. */
export default function SpinBottle() {
  const [b, setB] = usePersistentState<Bottle>('spin-bottle:board', newBottle(), cleanBottle);
  const [moving, setMoving] = useState(false);
  const may = useMay();
  const [picked, setMode] = useStored<Mode>('spin-bottle:mode', cleanMode);
  const mode: Mode = picked === 'prompts' && may('spin-bottle.prompts') ? 'prompts' : 'spin';
  const prompt = mode === 'prompts' && b.prompt != null ? PROMPTS[b.prompt] : undefined;
  const ms = reducedMotion() ? SPIN_MS_CALM : SPIN_MS;
  // The first picture shows where the bottle stopped (after a reload too); only spins turn it.
  const [animated, setAnimated] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setAnimated(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  const go = () => {
    if (moving) return;
    setB((cur) => spin(cur, undefined, mode === 'prompts' ? PROMPTS.length : 0));
    setMoving(true);
    sfx.tick();
    if (!reducedMotion()) timers.current.push(...[300, 650, 1050, 1500, 2050, 2700, 3400].map((at) => window.setTimeout(() => sfx.tick(), at)));
    timers.current.push(
      window.setTimeout(() => {
        setMoving(false);
        sfx.pop();
        buzz(30);
      }, ms),
    );
  };

  return (
    <div className="bd sb">
      {b.spins > 0 && <Finished game="spin-bottle" />}
      <ModeSeg
        value={mode}
        feature="spin-bottle.prompts"
        modes={[
          { id: 'spin', name: t('Just spin') },
          { id: 'prompts', name: t('Things to do') },
        ]}
        onPick={(m) => {
          if (moving) return;
          setMode(m);
          setB((cur) => ({ ...cur, prompt: null }));
        }}
      />
      <div className="sb-table">
        <div
          className="sb-bottle"
          style={{ transform: `translate(-50%, -50%) rotate(${b.deg}deg)`, transition: animated ? `transform ${ms}ms cubic-bezier(0.15, 0.55, 0.12, 1)` : 'none' }}
          aria-hidden="true"
        >
          <BottleArt />
        </div>
      </div>
      {/* Room kept for the card from the start: it arriving moves nothing. */}
      {mode === 'prompts' && (
        <div className="sb-prompt-room" aria-live="polite">
          {prompt && !moving && (
            <div className={`sb-prompt sb-prompt-${prompt.kind}`}>
              <span className="sb-prompt-kind">{t(KIND_NAME[prompt.kind])}</span>
              <p className="sb-prompt-text">{t(prompt.text)}</p>
            </div>
          )}
        </div>
      )}
      <div className="sticky-action">
        <BigButton size="xl" disabled={moving} onClick={go}>
          {t('Spin')}
        </BigButton>
      </div>
    </div>
  );
}

/** A bottle lying on the table, neck up (the neck is what points). */
function BottleArt() {
  return (
    <svg viewBox="0 0 40 120" width="100%" height="100%">
      <path d="M15 4h10v6c0 8 3 14 7 20 4 6 5 11 5 18v62c0 4-3 6-6 6H9c-3 0-6-2-6-6V48c0-7 1-12 5-18 4-6 7-12 7-20z" fill="var(--sb-glass, #2f9e6b)" />
      <rect x="14" y="1" width="12" height="6" rx="2" fill="var(--sb-cap, #e0b13c)" />
      <rect x="6" y="62" width="28" height="30" rx="3" fill="rgba(255,255,255,.85)" />
      <path d="M10 40c2-5 4-8 6-10" stroke="rgba(255,255,255,.55)" strokeWidth="3" strokeLinecap="round" fill="none" />
    </svg>
  );
}
