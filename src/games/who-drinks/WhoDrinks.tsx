import { useEffect, useRef, useState, type CSSProperties } from 'react';
import BigButton from '../../components/BigButton';
import { t } from '../../i18n';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { randomInt } from '../../lib/random';
import { useBarButton, useCrewButton } from '../../lib/turn';
import { useLightGround } from '../../lib/useTableDark';
import type { GameProps } from '../types';
import { pick } from '../../lib/random';
import Sheet from '../../components/Sheet';
import DeckPanel from '../../premium/DeckPanel';
import { LooksButton, ModeSeg, useMay, useStored } from '../../premium/RulesBits';
import { wheelLook } from '../../premium/cosmetics';
import { PACKS } from './packs';
import { allowedWho, cleanWho, wheelPool, type WhoSetup } from './premium';

const DECK_FEATURES = { packs: 'who-drinks.packs', filters: 'who-drinks.filters', presets: 'who-drinks.presets' } as const;
import Finished from '../../components/Finished';
import Avatar from '../../components/Avatar';
import FitText from '../../components/FitText';
import Glyph from '../../components/Glyph';

/**
 * The wheel's run: it goes round the circle a few times, slowing down, and stops on the winner. A big
 * crew goes round fewer times and a little faster, so a spin takes about as long with 20 as with 4.
 */
export function spinPlan(n: number, winner: number, extraLap: boolean) {
  const laps = n > 12 ? 1 : n > 6 ? 2 : 3;
  const steps = n * laps + winner + (extraLap && n <= 12 ? n : 0);
  const pace = Math.min(1, 24 / steps);
  return { steps, delay: (step: number) => Math.max(30, (45 + (step / steps) ** 3 * 380) * pace) };
}

export default function WhoDrinks({ players }: GameProps) {
  // By id: the crew can change between two spins.
  const [highlight, setHighlight] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: string; fate: string } | null>(null);
  const [setup, setSetup] = useStored<WhoSetup & { id?: string }>('who-drinks:setup', (raw) => ({ ...cleanWho(raw), id: typeof (raw as { id?: unknown })?.id === 'string' ? (raw as { id: string }).id : undefined }));
  const [open, setOpen] = useState(false);
  // The settings when the sheet opened: Cancel puts them back.
  const [before, setBefore] = useState(setup);
  const may = useMay();
  // Counted as a game from the first spin on.
  const [spun, setSpun] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const timer = useRef<number>(undefined);

  // Someone joins the table mid-game: the crew button beside the rules (not while the wheel turns).
  useCrewButton(spinning ? null : 'crew');
  // Wheel & fates live behind an options button in the bar, so the wheel keeps the whole screen.
  useBarButton('options', { label: t('Wheel & fates'), icon: 'options', run: () => (setBefore(setup), setOpen(true)) });

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const look = wheelLook();
  const spin = () => {
    if (spinning) return;
    setSpinning(true);
    setResult(null);
    const winner = randomInt(0, players.length - 1);
    const { steps, delay } = spinPlan(players.length, winner, randomInt(0, 1) === 1);
    let step = 0;
    const tick = () => {
      setHighlight(players[step % players.length].id);
      if (look.sound === 'pop') sfx.pop();
      else sfx.tick();
      buzz(5);
      if (step >= steps) {
        setSpinning(false);
        // Premium checked at every spin: without it, the classic wheel.
        const w = allowedWho(setup, may);
        const slice = pick(wheelPool(w, true));
        const fate = slice.kind === 'fate' ? slice.make(winner, players.length).text : t(slice.text);
        setResult({ id: players[winner].id, fate });
        setSpun(true);
        celebrate();
        return;
      }
      step++;
      timer.current = window.setTimeout(tick, delay(step) * look.slow);
    };
    tick();
  };

  const winner = result && players.find((p) => p.id === result.id);
  useLightGround(!!winner, winner?.color ?? '');

  return (
    // More than 12: smaller chips, four a row, so a crew of 20 fits under the board without scrolling.
    <div className={`who-drinks${players.length > 12 ? ' crowd' : ''}`}>
      {/* Spins go on and on: the game counts from its first spin on. */}
      {spun && <Finished game="who-drinks" />}
      {winner && result ? (
        <div className="result-card pop-in" style={{ '--chip': winner.color } as CSSProperties}>
          <div className="result-avatar wobble"><Avatar name={winner.name} color={winner.color} photo={winner.photo} /></div>
          <div className="result-name">{winner.name}</div>
          <div className="result-fate">{result.fate}</div>
        </div>
      ) : (
        <div className="who-drinks-hint">
          <span className="who-drinks-hint-emoji">
            <Glyph name={spinning ? 'shuffle' : 'eye'} />
          </span>
          {spinning ? t('Rolling…') : setup.scoring !== 'sips' && may('who-drinks.scoring') ? t('Who’s next?') : t('Who drinks?')}
        </div>
      )}

      <div className="spin-grid">
        {players.map((p) => (
          <div
            key={p.id}
            className={`spin-chip${highlight === p.id ? ' lit' : ''}${result?.id === p.id ? ' chosen' : ''}`}
            style={{ '--chip': p.color } as CSSProperties}
          >
            <span className="spin-chip-avatar"><Avatar name={p.name} color={p.color} photo={p.photo} /></span>
            <FitText className="spin-chip-name">{p.name}</FitText>
          </div>
        ))}
      </div>

      <Sheet
        open={open}
        onClose={() => (setSetup(before), setOpen(false))}
        title={t('Wheel & fates')}
        closeLabel={t('Cancel')}
        action={<BigButton onClick={() => setOpen(false)}>{t('Save')}</BigButton>}
      >
        <section className="section">
          <h3 className="section-title">{t('Playing for')}</h3>
          <ModeSeg
            value={may('who-drinks.scoring') ? setup.scoring : 'sips'}
            feature="who-drinks.scoring"
            modes={[
              { id: 'sips', name: t('Sips') },
              { id: 'points', name: t('Points') },
              { id: 'harmless', name: t('Harmless tasks') },
            ]}
            stack
            onPick={(scoring) => setSetup({ ...setup, scoring })}
          />
          <p className="nf-opt-note on">
            {setup.scoring === 'points' && may('who-drinks.scoring')
              ? t('No drinking fates: do the task, get the points.')
              : setup.scoring === 'harmless' && may('who-drinks.scoring')
                ? t('No drinking fates: harmless tasks only.')
                : t('The classic fates.')}
          </p>
        </section>
        <DeckPanel game="who-drinks" packs={PACKS} deck={setup.deck} presetId={setup.id} features={DECK_FEATURES} onChange={(deck, id) => setSetup({ ...setup, deck, id })} />
        <LooksButton categories={['wheel']} title={t('Wheels')} />
      </Sheet>

      <div className="sticky-action">
        <BigButton size="xl" onClick={spin} disabled={spinning}>
          {result ? t('Spin again') : t('Spin')}
        </BigButton>
      </div>
    </div>
  );
}
