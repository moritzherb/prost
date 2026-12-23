import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useHeld } from '../../lib/hold';
import { RowIcon } from '../../components/Icons';
import BigButton from '../../components/BigButton';
import NextName from '../../components/NextName';
import PlayingCard from '../../components/PlayingCard';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { newDeck, type Card } from '../../lib/cards';
import { buzz, cheer, sfx } from '../../lib/fx';
import { pick, shuffle } from '../../lib/random';
import { useTapGuard } from '../../lib/tapGuard';
import { useCrewButton, useTurnBubble } from '../../lib/turn';
import { useApp, type Player } from '../../state/AppState';
import type { GameProps } from '../types';
import Answers, { Verdict, VERDICT_DELAY_MS } from './Answers';
import BusRide from './BusRide';
import CardRow from './CardRow';
import { judge, questionsFor, type Guess, type Result } from './logic';
import Pyramid from './Pyramid';
import Tiebreak from './Tiebreak';
import Avatar from '../../components/Avatar';

/** How long the verdict stays before the next player is on (the bar on the button fills meanwhile; see .bd-auto-next). */
const AUTO_NEXT_MS = 2200;

export interface Seat {
  player: Player;
  hand: Card[];
  drank: number;
  gave: number;
}

export interface State {
  stage: 'setup' | 'intro' | 'turn' | 'done' | 'pyramid' | 'tiebreak' | 'driver';
  risky: boolean;
  dealerId: string;
  /** Turn order: starts left of the dealer, dealer goes last. */
  seats: Seat[];
  deck: Card[];
  round: number;
  turn: number;
  reveal: { card: Card; result: Result } | null;
  /** Players tied for most cards after the pyramid. */
  tied: Player[];
  driver: Player | null;
}

function seatOrder(players: Player[], dealerId: string): Seat[] {
  const i = Math.max(0, players.findIndex((p) => p.id === dealerId));
  return [...players.slice(i + 1), ...players.slice(0, i + 1)].map((player) => ({ player, hand: [], drank: 0, gave: 0 }));
}

export const freshState = (players: Player[]): State => ({
  stage: 'setup',
  risky: false,
  // A room's member list can still be empty right after a reload.
  dealerId: players.length ? pick(players).id : '',
  seats: [],
  deck: [],
  round: 0,
  turn: 0,
  reveal: null,
  tied: [],
  driver: null,
});

/**
 * Several phones (BusDriverOnline.tsx): the state is the room's, only the host plays part 1 and the
 * tiebreaker, and the pyramid and the bus ride are the online ones.
 */
export interface BusOnline {
  s: State;
  setS: (s: State) => void;
  host: boolean;
  /** The host's name, for "Waiting for …". */
  hostName: string;
  pyramid: (seats: Seat[], deck: Card[], onDone: (losers: Player[]) => void) => ReactNode;
  ride: (driver: Player, restart: () => void) => ReactNode;
  /** Shown above the dealer pick: who in the room can't be dealt in (an old app). */
  notice?: ReactNode;
}

export default function BusDriver({ players, exit, online }: GameProps & { online?: BusOnline }) {
  // Groups who know the game skip the explanations and the round intros.
  const known = useApp().knows('bus-driver');
  const roundStart = known ? 'turn' : 'intro';
  const [local, setLocal] = useState<State>(() => freshState(players));
  const s = online ? online.s : local;
  const setS = online ? online.setS : setLocal;
  // On one phone everyone plays here; in a room only the host taps (the others watch).
  const host = !online || online.host;
  const waiting = (text: string) => (
    <div className="bd">
      <div className="connecting">
        <h2 className="bd-title">{t('Bus Driver')}</h2>
        <p className="lead">{text}</p>
      </div>
    </div>
  );
  const timer = useRef<number>(undefined);
  // Blocks a double tap from answering twice before React re-renders.
  const answered = useRef(false);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // The verdict is gone: the next answer counts. In a room it also goes when the player on turn leaves.
  useEffect(() => {
    if (!s.reveal) answered.current = false;
  }, [s.reveal]);
  useEffect(() => {
    if (s.stage === 'driver') cheer();
  }, [s.stage]);

  // Without the round intros (game known), a short card still flags each new question.
  const [flash, setFlash] = useState<number | null>(null);
  useEffect(() => {
    if (!known || s.stage !== 'turn') return;
    setFlash(s.round);
    const id = window.setTimeout(() => setFlash(null), 1700);
    return () => window.clearTimeout(id);
  }, [known, s.stage, s.round]);

  const questions = questionsFor(s.risky);
  const question = questions[s.round];
  const seat = s.seats[s.turn];
  useTurnBubble(s.stage === 'turn' ? seat?.player : null);
  useCrewButton(s.stage === 'setup' && host ? (online ? 'room' : 'crew') : null);
  const dealer = players.find((p) => p.id === s.dealerId);

  // The dealer picked is still playing (in a room someone can leave), else the first player.
  const dealerNow = players.some((p) => p.id === s.dealerId) ? s.dealerId : (players[0]?.id ?? '');
  const start = (dealerId = dealerNow) =>
    setS({ ...s, dealerId, stage: roundStart, seats: seatOrder(players, dealerId), deck: shuffle(newDeck()), round: 0, turn: 0, reveal: null });

  // Picking the dealer by chance: the light runs round the players, slowing down, lands on one, and
  // the cards are dealt. `lit` is who it's on now (null: not rolling).
  const [lit, setLit] = useState<{ id: string; landed: boolean } | null>(null);
  const roll = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(roll.current), []);
  const rollDealer = () => {
    if (lit) return;
    const target = pick(players);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || players.length < 2) return start(target.id);
    const n = players.length;
    const from = Math.max(0, players.findIndex((p) => p.id === s.dealerId));
    // A dozen steps or more (laps round the table), then on to the one it lands on.
    const total = Math.max(3, Math.ceil(12 / n)) * n + ((players.findIndex((p) => p.id === target.id) - from + n) % n);
    const step = (k: number) => {
      const p = players[(from + k) % n];
      if (k >= total) {
        setLit({ id: p.id, landed: true });
        sfx.tada();
        buzz();
        roll.current = window.setTimeout(() => {
          setLit(null);
          start(p.id);
        }, 900);
        return;
      }
      setLit({ id: p.id, landed: false });
      sfx.tick();
      // Quick at first, then slower and slower.
      roll.current = window.setTimeout(() => step(k + 1), 70 + 380 * (k / total) ** 2.2);
    };
    step(1);
  };

  const answer = (guess: Guess) => {
    if (s.reveal || answered.current || !guard.ready()) return;
    answered.current = true;
    // Deck empty (lots of players)? Open a fresh one.
    const fresh = s.deck.length === 0;
    const [card, ...deck] = fresh ? shuffle(newDeck()) : s.deck;
    const result = judge(s.round, seat.hand, guess, card);
    const seats = s.seats.map((x, i) =>
      i === s.turn
        ? {
            ...x,
            hand: [...x.hand, card],
            drank: x.drank + (result.outcome === 'correct' ? 0 : result.sips),
            gave: x.gave + (result.outcome === 'correct' ? result.sips : 0),
          }
        : x,
    );
    setS({ ...s, seats, deck, reveal: { card, result } });

    // Let the card flip before the verdict lands.
    timer.current = window.setTimeout(() => {
      if (result.outcome === 'correct') cheer();
      else {
        sfx.boo();
        buzz(result.outcome === 'same' ? [80, 60, 80, 60, 200] : [60, 40, 120]);
      }
    }, VERDICT_DELAY_MS);
  };

  // After the verdict, the next player is on by themselves (a tap on the button skips the wait);
  // not while Shot-o-Clock is over the game (lib/hold.ts).
  const shotHeld = useHeld();
  useEffect(() => {
    if (!s.reveal || !host || shotHeld) return;
    const id = window.setTimeout(next, VERDICT_DELAY_MS + AUTO_NEXT_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.reveal, shotHeld]);

  // The next player's answers come up where the button is, also when it was just pressed for them.
  const guard = useTapGuard();
  const next = () => {
    guard.mark();
    const lastTurn = s.turn + 1 >= s.seats.length;
    if (!lastTurn) return setS({ ...s, turn: s.turn + 1, reveal: null });
    const lastRound = s.round + 1 >= questions.length;
    setS({ ...s, stage: lastRound ? 'done' : roundStart, round: lastRound ? s.round : s.round + 1, turn: 0, reveal: null });
  };

  /* ---------- Setup: pick the dealer, risky mode ---------- */
  if (s.stage === 'setup') {
    if (!host) return waiting(t('Waiting for {name} to deal…', { name: online!.hostName }));
    return (
      <div className="bd">
        <div className="bd-head">
          <span className="kicker">{t('Part 1: Collect your cards')}</span>
          <h2 className="bd-title">{t('Who’s dealing?')}</h2>
          {!known && <p className="lead">{t('Play starts left of the dealer. The dealer plays too and goes last.')}</p>}
        </div>
        {online?.notice}

        <div className="pick-grid">
          {players.map((p) => (
            <Tap
              key={p.id}
              className={`pick-chip${p.id === (lit?.id ?? dealerNow) ? ' selected' : ''}${lit?.landed && p.id === lit.id ? ' landed' : ''}`}
              style={{ '--chip': p.color } as CSSProperties}
              disabled={!!lit}
              onClick={() => setS({ ...s, dealerId: p.id })}
            >
              <span className="pick-chip-avatar"><Avatar name={p.name} color={p.color} photo={p.photo} /></span>
              <span className="pick-chip-name">{p.name}</span>
              {p.id === (lit?.id ?? dealerNow) && <span className="pick-chip-badge">{t('Dealer')}</span>}
            </Tap>
          ))}
        </div>
        {/* Chance picks the dealer, and the cards are dealt straight away. */}
        <button type="button" className="text-btn random-btn" disabled={!!lit} onClick={rollDealer}>
          {t('Pick a random dealer')}
        </button>

        <div className="settings-list">
          <button
            type="button"
            role="switch"
            aria-checked={s.risky}
            className={`setting-row${s.risky ? ' on' : ''}`}
            onClick={() => {
              sfx.pop();
              buzz();
              setS({ ...s, risky: !s.risky });
            }}
          >
            <span className="setting-emoji" aria-hidden="true">
              <RowIcon name="risk" />
            </span>
            <span className="setting-text">
              <span className="setting-label">{t('Risky mode')}</span>
              <span className="setting-hint">{t('Adds a 5th question: guess the exact suit.')}</span>
            </span>
            <span className="switch">
              <span className="switch-knob" />
            </span>
          </button>
        </div>

        <div className="sticky-action">
          <BigButton size="xl" disabled={!!lit} onClick={() => start()}>
            {t('Deal the cards')}
          </BigButton>
        </div>
      </div>
    );
  }

  /* ---------- Done: everyone has their cards ---------- */
  if (s.stage === 'done') {
    return (
      <div className="bd">
        <div className="bd-head">
          <span className="kicker">{t('Part 1 done')}</span>
          <h2 className="bd-title">{t('Everyone’s got their cards.')}</h2>
        </div>

        <div className="bd-summary">
          {s.seats.map((x) => (
            <div key={x.player.id} className="bd-summary-row">
              <div className="bd-summary-who">
                <span className="bd-avatar sm" style={{ background: x.player.color }}>
                  <Avatar name={x.player.name} color={x.player.color} photo={x.player.photo} />
                </span>
                <span className="bd-summary-name">{x.player.name}</span>
                <span className="bd-summary-stats">
                  {t('drank {drank} · gave {gave}', { drank: x.drank, gave: x.gave })}
                </span>
              </div>
              <div className="bd-summary-hand">
                {x.hand.map((c, i) => (
                  <PlayingCard key={i} card={c} size="sm" />
                ))}
              </div>
            </div>
          ))}
        </div>

        {host && (
          <div className="sticky-action">
            <BigButton size="xl" onClick={() => setS({ ...s, stage: 'pyramid' })}>
              {t('Part 2: The pyramid')}
            </BigButton>
          </div>
        )}
      </div>
    );
  }

  const restart = () => setS({ ...s, stage: 'setup', seats: [], round: 0, turn: 0, reveal: null, tied: [], driver: null });

  /* ---------- Part 2: pyramid and tiebreaker, part 3: the bus ride ---------- */
  if (s.stage === 'pyramid') {
    if (online) return online.pyramid(s.seats, s.deck, (losers) => setS(losers.length === 1 ? { ...s, stage: 'driver', driver: losers[0] } : { ...s, stage: 'tiebreak', tied: losers }));
    return (
      <Pyramid
        seats={s.seats}
        deck={s.deck}
        onDone={(losers) =>
          setS(losers.length === 1 ? { ...s, stage: 'driver', driver: losers[0] } : { ...s, stage: 'tiebreak', tied: losers })
        }
      />
    );
  }

  if (s.stage === 'tiebreak') {
    if (!host) return waiting(t('Tiebreaker on {name}’s phone…', { name: online!.hostName }));
    // shortcut: when one of them leaves the room the others start again on new cards, also who was safe; keep their cards if that ever bothers anyone.
    return <Tiebreak key={s.tied.map((p) => p.id).join()} tied={s.tied} onDone={(driver) => setS({ ...s, stage: 'driver', driver })} />;
  }

  if (s.stage === 'driver' && s.driver) {
    if (online) return online.ride(s.driver, restart);
    return <BusRide driver={s.driver} onPlayAgain={restart} onExit={exit} />;
  }

  const progress = (
    <div className="bd-progress" aria-label={t('Round {n} of {total}', { n: s.round + 1, total: questions.length })}>
      {questions.map((q, i) => (
        <span key={q.id} className={i < s.round ? 'done' : i === s.round ? 'now' : ''} />
      ))}
    </div>
  );

  /* ---------- Round intro ---------- */
  if (s.stage === 'intro') {
    const sips = s.round + 1;
    const hasSame = question.id === 'higher-lower' || question.id === 'inside-outside';
    const first = s.seats[0].player;
    return (
      <div className="bd">
        {progress}
        <div className="bd-intro fade-up">
          <span className="kicker">
            {t('Round {n} of {total}', { n: s.round + 1, total: questions.length })}
          </span>
          <h2 className="bd-title big">{t(question.title)}</h2>
          <p className="lead">{t(question.explain)}</p>
          <div className="bd-rules">
            <span className="bd-rule good">{t('Right → give out {n}', { n: sips })}</span>
            <span className="bd-rule bad">{t('Wrong → drink {n}', { n: sips })}</span>
            {hasSame && <span className="bd-rule bad">{t('Same value → drink {n}', { n: sips * 2 })}</span>}
          </div>
        </div>
        <div className="bd-first">
          <span className="bd-avatar sm" style={{ background: first.color }}>
            <Avatar name={first.name} color={first.color} photo={first.photo} />
          </span>
          <span>
            <strong>{first.name}</strong> {t('starts')}
            {dealer ? `, ${t('{name} deals', { name: dealer.name })}` : ''}
          </span>
        </div>
        {host && (
          <div className="sticky-action">
            <BigButton size="xl" onClick={() => setS({ ...s, stage: 'turn' })}>
              {t('Let’s go')}
            </BigButton>
          </div>
        )}
      </div>
    );
  }

  /* ---------- A player's turn ---------- */
  const { reveal } = s;
  const isDealer = seat.player.id === s.dealerId;
  const nextLabel =
    s.turn + 1 < s.seats.length
      ? <NextName text={t('Next: {name}')} name={s.seats[s.turn + 1].player.name} />
      : s.round + 1 < questions.length
        ? t('Next round')
        : t('Show everyone’s cards');
  // The hand already contains the revealed card once answered; show it in the flip slot instead.
  const held = reveal ? seat.hand.slice(0, -1) : seat.hand;

  return (
    <div className="bd bd-turn fill">
      {progress}

      {flash !== null && (
        <button key={flash} type="button" className="bd-flash" onClick={() => setFlash(null)}>
          <span className="bd-flash-card">
            <span className="kicker">{t('Round {n} of {total}', { n: s.round + 1, total: questions.length })}</span>
            <span className="bd-flash-title">{t(question.title)}</span>
          </span>
        </button>
      )}

      <div className="bd-player">
        <span className="bd-avatar" style={{ background: seat.player.color }}>
          <Avatar name={seat.player.name} color={seat.player.color} photo={seat.player.photo} />
        </span>
        <span className="bd-player-text">
          <span className="bd-player-name">{seat.player.name}</span>
          <span className="bd-player-sub">
            {isDealer ? `${t('Dealer')}, ` : ''}
            {t('{n} of {total}', { n: s.turn + 1, total: s.seats.length })}
          </span>
        </span>
      </div>

      <CardRow count={held.length + 1}>
        {held.map((c, i) => (
          <PlayingCard key={i} card={c} />
        ))}
        <PlayingCard key={`slot-${s.round}-${s.turn}`} card={reveal?.card} faceUp={!!reveal} waiting={!reveal} />
      </CardRow>

      <h2 className="bd-question">{t(question.title)}</h2>

      {/* Answers, or the verdict and "next": one room of the same height, so the cards never move. */}
      <div className="bd-foot">
        {reveal ? (
          <>
            <ResultBanner result={reveal.result} />
            {host && (
              <BigButton size="xl" variant="light" className="bd-auto-next" onClick={next}>
                {nextLabel} →
              </BigButton>
            )}
          </>
        ) : host ? (
          <Answers questionId={question.id} onAnswer={answer} />
        ) : (
          <p className="lead center">{t('{name} says the answer, {host} taps it in.', { name: seat.player.name, host: online!.hostName })}</p>
        )}
      </div>
    </div>
  );
}

function ResultBanner({ result }: { result: Result }) {
  const n = result.sips;
  const one = n === 1;
  const copy = {
    correct: { icon: 'party' as const, title: t('Correct'), sub: one ? t('Give out {n} sip', { n }) : t('Give out {n} sips', { n }) },
    wrong: { icon: 'beer' as const, title: t('Wrong'), sub: one ? t('Drink {n} sip', { n }) : t('Drink {n} sips', { n }) },
    same: { icon: 'zap' as const, title: t('Same value'), sub: t('Double trouble: drink {n} sips', { n }) },
  }[result.outcome];
  return <Verdict tone={result.outcome} {...copy} />;
}
