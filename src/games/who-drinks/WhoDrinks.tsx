import { useEffect, useRef, useState, type CSSProperties } from 'react';
import BigButton from '../../components/BigButton';
import { t } from '../../i18n';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { randomInt } from '../../lib/random';
import { useCrewButton } from '../../lib/turn';
import type { GameProps } from '../types';
import { pick } from '../../lib/random';
import Sheet from '../../components/Sheet';
import DeckPanel, { typedCard } from '../../premium/DeckPanel';
import { LooksButton, ModeSeg, useMay, useStored } from '../../premium/RulesBits';
import { wheelLook } from '../../premium/cosmetics';
import { PACKS } from './packs';
import { allowedWho, cleanWho, wheelPool, type WhoSetup } from './premium';

const DECK_FEATURES = { packs: 'who-drinks.packs', cards: 'who-drinks.cards', filters: 'who-drinks.filters', presets: 'who-drinks.presets' } as const;
import Finished from '../../components/Finished';
import Avatar from '../../components/Avatar';
import FitText from '../../components/FitText';
import Glyph from '../../components/Glyph';

export default function WhoDrinks({ players }: GameProps) {
  const [highlight, setHighlight] = useState<number | null>(null);
  const [result, setResult] = useState<{ index: number; fate: string; points?: number } | null>(null);
  const [setup, setSetup] = useStored<WhoSetup & { id?: string }>('who-drinks:setup', (raw) => ({ ...cleanWho(raw), id: typeof (raw as { id?: unknown })?.id === 'string' ? (raw as { id: string }).id : undefined }));
  const [open, setOpen] = useState(false);
  // Points scoring: everyone's points this game, by player id.
  const [points, setPoints] = useState<Record<string, number>>({});
  const may = useMay();
  // Counted as a game from the first spin on.
  const [spun, setSpun] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const timer = useRef<number>(undefined);

  // Someone joins the table mid-game: the crew button beside the rules.
  useCrewButton('crew');

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const look = wheelLook();
  const spin = () => {
    if (spinning) return;
    setSpinning(true);
    setResult(null);
    const winner = randomInt(0, players.length - 1);
    // Cycle around the circle a few times, slowing down, and stop on the winner.
    const steps = players.length * 3 + winner + randomInt(0, 1) * players.length;
    let step = 0;
    const tick = () => {
      setHighlight(step % players.length);
      if (look.sound === 'pop') sfx.pop();
      else sfx.tick();
      buzz(5);
      if (step >= steps) {
        setSpinning(false);
        // Premium checked at every spin: without it, the classic wheel.
        const w = allowedWho(setup, may);
        const slice = pick(wheelPool(w, true));
        const fate = slice.kind === 'fate' ? slice.make(winner, players.length).text : slice.custom ? typedCard(slice.text) : t(slice.text);
        setResult({ index: winner, fate, ...(w.scoring === 'points' ? { points: randomInt(1, 3) } : {}) });
        setSpun(true);
        celebrate();
        return;
      }
      step++;
      const progress = step / steps;
      timer.current = window.setTimeout(tick, (45 + progress ** 3 * 380) * look.slow);
    };
    tick();
  };

  const winner = result ? players[result.index] : null;

  return (
    <div className="who-drinks">
      {/* Spins go on and on: the game counts from its first spin on. */}
      {spun && <Finished game="who-drinks" />}
      {winner && result ? (
        <div className="result-card pop-in" style={{ '--chip': winner.color } as CSSProperties}>
          <div className="result-avatar wobble"><Avatar name={winner.name} color={winner.color} photo={winner.photo} /></div>
          <div className="result-name">{winner.name}</div>
          <div className="result-fate">{result.fate}</div>
          {result.points != null && (
            <BigButton
              variant="light"
              onClick={() => {
                setPoints((p) => ({ ...p, [winner.id]: (p[winner.id] ?? 0) + result.points! }));
                setResult({ ...result, points: undefined });
              }}
            >
              {t('Done: +{n} points', { n: result.points })}
            </BigButton>
          )}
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
        {players.map((p, i) => (
          <div
            key={p.id}
            className={`spin-chip${highlight === i ? ' lit' : ''}${result?.index === i ? ' chosen' : ''}`}
            style={{ '--chip': p.color } as CSSProperties}
          >
            <span className="spin-chip-avatar"><Avatar name={p.name} color={p.color} photo={p.photo} /></span>
            <FitText className="spin-chip-name">{p.name}</FitText>
          </div>
        ))}
      </div>

      {Object.keys(points).length > 0 && (
        <p className="pl-rules center">
          {players
            .filter((p) => points[p.id])
            .map((p) => `${p.name} ${points[p.id]}`)
            .join(' · ')}
        </p>
      )}
      {!spinning && (
        <button type="button" className="text-btn nf-looks" onClick={() => setOpen(true)}>
          {t('Wheel & fates')}
        </button>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} tall title={t('Wheel & fates')} closeLabel={t('Done')}>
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
