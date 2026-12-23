import { useEffect, useRef, useState } from 'react';
import Alert from '../../components/Alert';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import PickTwo, { pickedOf } from '../../components/PickTwo';
import PlayingCard from '../../components/PlayingCard';
import WhoStarts from '../../components/WhoStarts';
import { t } from '../../i18n';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { useHeld } from '../../lib/hold';
import { pick } from '../../lib/random';
import { load, save } from '../../lib/storage';
import { useCrewButton, usePlaying, useResetButton } from '../../lib/turn';
import { useStored } from '../../premium/RulesBits';
import { useApp, type Player } from '../../state/AppState';
import type { GameProps } from '../types';
import { bestKey, better, cleanBest, cleanSetup, clock, leaders, newPairs, sets, settle, turnOver, type Best, type Pairs as Game, type Setup } from './logic';
import './Pairs.css';

/** How long found or missed cards stay up before they leave or turn back. */
const SHOW_HIT_MS = 800;
const SHOW_MISS_MS = 1300;

/** What the setup says it is, in one line, so the variant is clear before the deal. */
function variantLine(s: Setup) {
  const n = s.decks * 52;
  return s.match === 'fours' ? t('{n} cards. A set is four cards of the same rank.', { n }) : t('{n} cards. A pair is two cards of the same rank.', { n });
}

export default function Pairs({ players, exit }: GameProps) {
  const known = useApp().knows('pairs');
  const [setup, setSetup] = useStored('pairs:setup', cleanSetup);
  const [pair, setPair] = useState<string[]>(() => players.slice(0, 2).map((p) => p.id));
  // Random until someone picks, as in the other duels.
  const [starterId, setStarterId] = useState<string | undefined>(() => pick(players.slice(0, 2))?.id);
  const [g, setG] = useState<Game | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [endedAt, setEndedAt] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const two = pickedOf(players, pair);
  // Two players need two in the crew; with fewer it can only be Solo.
  const duel = setup.mode === 'duel' && players.length >= 2;
  const seats = duel ? two : players.slice(0, 1);
  usePlaying(!!g);
  useCrewButton(g ? null : 'crew');
  useResetButton(g && !g.over && g.turns > 0 ? () => setAsking(true) : null);

  const restart = () => {
    setG(null);
    setStartedAt(null);
    setEndedAt(null);
  };

  if (!g) {
    const starter = two.find((p) => p.id === starterId) ?? two[0];
    return (
      <div className="bd">
        {duel && players.length > 2 && <PickTwo players={players} picked={pair} onChange={setPair} />}
        {duel && two.length === 2 && <WhoStarts players={two} starterId={starter?.id} onPick={setStarterId} lead={!known && t('A found set stays with you, and you go again. Most sets wins.')} />}
        {!duel && (
          <div className="bd-head">
            <h2 className="bd-title">{t('Solo')}</h2>
            {!known && <p className="lead">{t('Clear the board in as few turns as you can. Your best result is kept on this phone.')}</p>}
          </div>
        )}

        <section className="section">
          <h3 className="section-title">{t('Players')}</h3>
          <div className="nf-opt pt-setting" role="radiogroup" aria-label={t('Players')}>
            {(['solo', 'duel'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={(m === 'duel') === duel}
                disabled={m === 'duel' && players.length < 2}
                className={`nf-pill${(m === 'duel') === duel ? ' on' : ''}`}
                onClick={() => setSetup({ ...setup, mode: m })}
              >
                {m === 'solo' ? t('Solo') : t('Two players')}
              </button>
            ))}
          </div>
          {players.length < 2 && <p className="nf-opt-note">{t('Two players need two people in the crew.')}</p>}
        </section>

        <section className="section">
          <h3 className="section-title">{t('Cards')}</h3>
          <div className="nf-opt pt-setting" role="radiogroup" aria-label={t('Cards')}>
            {([1, 2] as const).map((d) => (
              <button key={d} type="button" role="radio" aria-checked={setup.decks === d} className={`nf-pill${setup.decks === d ? ' on' : ''}`} onClick={() => setSetup({ ...setup, decks: d })}>
                {d === 1 ? t('One deck') : t('Two decks')}
              </button>
            ))}
          </div>
        </section>

        <section className="section">
          <h3 className="section-title">{t('A match is')}</h3>
          <div className="nf-opt pt-setting" role="radiogroup" aria-label={t('A match is')}>
            {(['pairs', 'fours'] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={setup.match === m} className={`nf-pill${setup.match === m ? ' on' : ''}`} onClick={() => setSetup({ ...setup, match: m })}>
                {m === 'pairs' ? t('A pair') : t('Four of a kind')}
              </button>
            ))}
          </div>
        </section>

        <p className="pr-variant center">{variantLine(setup)}</p>

        <div className="sticky-action">
          <BigButton
            size="xl"
            disabled={duel && two.length < 2}
            onClick={() => {
              const start = duel ? Math.max(0, two.findIndex((p) => p.id === starter?.id)) : 0;
              setG(newPairs({ ...setup, mode: duel ? 'duel' : 'solo' }, duel ? 2 : 1, start));
            }}
          >
            {duel && two.length < 2 ? t('Pick two players') : t('Deal the cards')}
          </BigButton>
        </div>
      </div>
    );
  }

  if (g.over) return <PairsEnd g={g} seats={seats} duel={duel} setup={setup} ms={(endedAt ?? Date.now()) - (startedAt ?? Date.now())} onAgain={restart} exit={exit} />;

  return (
    <>
      <Table
        g={g}
        seats={seats}
        duel={duel}
        startedAt={startedAt}
        onTurn={(i) => {
          if (startedAt == null) setStartedAt(Date.now());
          sfx.tick();
          const next = turnOver(g, i);
          if (next.shown === 'hit') buzz(12);
          setG(next);
        }}
        onSettle={() => {
          const next = settle(g);
          if (next.over) setEndedAt(Date.now());
          setG(next);
        }}
      />
      {asking && (
        <Alert
          title={t('Start over?')}
          text={t('The cards are dealt again.')}
          action={t('Start over')}
          onConfirm={() => {
            setAsking(false);
            restart();
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
}

function Table({ g, seats, duel, startedAt, onTurn, onSettle }: { g: Game; seats: Player[]; duel: boolean; startedAt: number | null; onTurn: (i: number) => void; onSettle: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  // The shown cards stay a moment, then leave or turn back; not while Shot-o-Clock is over them (lib/hold.ts).
  const held = useHeld();
  const settleRef = useRef(onSettle);
  settleRef.current = onSettle;
  useEffect(() => {
    if (!g.shown || held) return;
    const id = window.setTimeout(() => settleRef.current(), g.shown === 'hit' ? SHOW_HIT_MS : SHOW_MISS_MS);
    return () => window.clearTimeout(id);
  }, [g.shown, g.open, held]);
  // Solo's clock.
  useEffect(() => {
    if (duel || startedAt == null) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [duel, startedAt]);

  return (
    <div className="bd pr">
      {duel ? (
        <div className="pr-scores">
          {seats.map((p, i) => (
            <div key={p.id} className={`pr-seat${g.turn === i ? ' on' : ''}`} aria-current={g.turn === i ? 'true' : undefined}>
              <span className="bd-avatar xs" style={{ background: p.color }}>
                <Avatar name={p.name} color={p.color} photo={p.photo} />
              </span>
              <span className="pr-seat-name">{p.name}</span>
              <span className="pr-seat-score">{g.scores[i]}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="pr-solo">
          <span>{t('Turns: {n}', { n: g.turns })}</span>
          <span>{t('Found: {n} of {total}', { n: g.scores[0], total: sets(g) })}</span>
          <span className="pr-clock">{clock(startedAt == null ? 0 : now - startedAt)}</span>
        </div>
      )}
      <p className={`pr-said center${g.shown ? ` ${g.shown}` : ''}`} aria-live="polite">
        {g.shown === 'hit' ? (g.need === 4 ? t('Four of a kind!') : t('A pair!')) : g.shown === 'miss' ? t('No match') : duel ? <span className="sr-only">{t('{name}’s turn', { name: seats[g.turn]?.name ?? '' })}</span> : t('Turn over {n} cards', { n: g.need })}
      </p>
      <div className={`pr-board${g.cards.length > 52 ? ' big' : ''}`}>
        <div className="pr-grid">
          {g.cards.map((c, i) => {
            const open = g.open.includes(i);
            return (
              <button
                key={i}
                type="button"
                className={`pr-cell${g.gone[i] ? ' gone' : ''}${open && g.shown ? ` ${g.shown}` : ''}`}
                disabled={g.gone[i] || open || !!g.shown}
                onClick={() => onTurn(i)}
                aria-label={open ? undefined : t('Card {n}', { n: i + 1 })}
              >
                <PlayingCard card={c} faceUp={open} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PairsEnd({ g, seats, duel, setup, ms, onAgain, exit }: { g: Game; seats: Player[]; duel: boolean; setup: Setup; ms: number; onAgain: () => void; exit: () => void }) {
  // Solo: the result against the best one on this phone, saved once.
  const [solo] = useState(() => {
    if (duel) return null;
    const key = bestKey(setup);
    const old = cleanBest(load<unknown>(key, null));
    const mine: Best = { turns: g.turns, ms };
    const record = better(mine, old);
    if (record) save(key, mine);
    return { record, best: record ? mine : old };
  });
  useEffect(() => celebrate(), []);
  const top = leaders(g);
  const title = duel ? (top.length > 1 ? t('A draw') : t('{name} wins', { name: seats[top[0]]?.name ?? '' })) : t('Board cleared in {n} turns', { n: g.turns });
  return (
    <div className="bd">
      <div className="bd-head center">
        <span className="kicker">{solo?.record ? t('New best!') : t('Pairs')}</span>
        <h2 className="bd-title big">{title}</h2>
        {!duel && <p className="lead">{t('Time: {time}', { time: clock(ms) })}</p>}
        {solo && !solo.record && solo.best && <p className="lead">{t('Best: {n} turns in {time}', { n: solo.best.turns, time: clock(solo.best.ms) })}</p>}
      </div>
      {duel && (
        <section className="panel">
          <h3 className="section-title">{g.need === 4 ? t('Sets') : t('Pairs')}</h3>
          <div className="ftd-tally">
            {seats.map((p, i) => (
              <div key={p.id} className="ftd-tally-row">
                <span className="bd-avatar xs" style={{ background: p.color }}>
                  <Avatar name={p.name} color={p.color} photo={p.photo} />
                </span>
                <span className="ftd-tally-name">{p.name}</span>
                <span className="ftd-tally-num">{g.scores[i]}</span>
              </div>
            ))}
          </div>
        </section>
      )}
      <Finished game="pairs" players={seats.length ? seats : undefined} end />
      <EndActions again={onAgain} exit={exit} />
    </div>
  );
}
