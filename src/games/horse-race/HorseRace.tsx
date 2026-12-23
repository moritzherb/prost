import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useHeld } from '../../lib/hold';
import { useCrewButton, usePlaying } from '../../lib/turn';
import { RowIcon } from '../../components/Icons';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import DeckCount from '../../components/DeckCount';
import PlayingCard, { CardFace } from '../../components/PlayingCard';
import SuitIcon from '../../components/Suit';
import Glyph from '../../components/Glyph';
import { t, tx } from '../../i18n';
import { SUITS, type Suit } from '../../lib/cards';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { pick } from '../../lib/random';
import { useApp, type Player } from '../../state/AppState';
import type { GameProps } from '../types';
import { DEFAULT_STAKE, leaders, newRace, racePoints, sipsForRow, STAKE_MIN, step, winnings, type Effect, type Race } from './logic';
import { allowedRace, CLASSIC_RACE, type RaceRules } from './premium';
import RulesPanel, { cleanSetup, modeText } from './RulesPanel';
import { Standings, useMay, useStored } from '../../premium/RulesBits';
import { unlocked } from '../../premium/catalog';
import { getEntitlements } from '../../premium/store';
import { selectedCosmetic } from '../../premium/cosmetics';
import { newCoats } from './RaceFigures';
import { Racer, Winner } from './Racer';
import Finished from '../../components/Finished';
import Avatar from '../../components/Avatar';
import { useBox } from '../../lib/useBox';

const SUIT_NAME: Record<Suit, string> = { hearts: tx('Hearts'), diamonds: tx('Diamonds'), spades: tx('Spades'), clubs: tx('Clubs') };
const RED = (s: Suit) => s === 'hearts' || s === 'diamonds';
const AUTO_MS = 1300;
const sips = (n: number) => (n === 1 ? t('1 sip') : t('{n} sips', { n }));
const points = (n: number) => (Math.abs(n) === 1 ? t('{n} point', { n }) : t('{n} points', { n }));
/** English; render with t(). */
const EFFECT_TEXT: Record<Effect, string> = { boost: tx('{suit} jumps two rows'), back: tx('{suit} falls back a row'), still: tx('Nothing moves.') };

/** What a commentator says (Premium looks), or nothing for the classic one. English; render with t(). */
const CALLS: Record<string, Record<'side' | 'through' | 'lead' | 'win', string>> = {
  sportscaster: { side: tx('And a twist on the rail!'), through: tx('Gone! Nobody backed that one!'), lead: tx('{suit} takes the lead!'), win: tx('What a finish!') },
  posh: { side: tx('I say, a card from the rail.'), through: tx('Unbacked, and off it trots.'), lead: tx('{suit} edges ahead. Quite splendid.'), win: tx('A most distinguished victory.') },
  arcade: { side: tx('BONUS CARD!'), through: tx('OUT OF BOUNDS!'), lead: tx('{suit} PULLS AHEAD!'), win: tx('NEW HIGH SCORE!') },
};

/** A Championship: how many races, how many are done, and everyone's total so far. */
interface Cup {
  rules: RaceRules;
  done: number;
  totals: Record<string, number>;
}

export default function HorseRace({ players, exit }: GameProps) {
  const known = useApp().knows('horse-race');
  const [bets, setBets] = useState<Record<string, Suit>>({});
  const [race, setRace] = useState<Race | null>(null);
  // The sips everyone stakes on their horse.
  const [stakes, setStakes] = useState<Record<string, number>>({});
  // The race picked (Premium checked whenever it's shown and when it starts); a Championship keeps its own.
  const [setup, setSetup] = useStored('horse-race:setup', cleanSetup);
  const may = useMay();
  const [cup, setCup] = useState<Cup | null>(null);
  const [inPlay, setInPlay] = useState<RaceRules>(CLASSIC_RACE);
  const next = cup?.rules ?? allowedRace(setup.rules, may);
  const rules = race ? inPlay : next;
  const maxStake = rules.maxStake;
  const stake = (p: Player) => Math.min(stakes[p.id] ?? DEFAULT_STAKE, maxStake);
  const forPoints = rules.betting === 'points';
  const unit = forPoints ? points : sips;
  const changeStake = (p: Player, by: number) => {
    const n = Math.min(maxStake, Math.max(STAKE_MIN, stake(p) + by));
    if (n === stake(p)) return;
    sfx.tick();
    buzz(6);
    setStakes({ ...stakes, [p.id]: n });
  };
  // A narrow list of bets puts the suits on a line of their own.
  const [betsBox, betsSize] = useBox<HTMLDivElement>();
  usePlaying(!!race);
  useCrewButton(race ? null : 'crew');
  const [auto, setAuto] = useState(false);
  // Shot-o-Clock over the game: auto play waits (lib/hold.ts).
  const held = useHeld();

  // Auto play: one card after the other, with a longer pause when someone gives out sips.
  // Timed from the last card only: other redraws (the commentary, a resize) don't push the next card back.
  useEffect(() => {
    if (!auto || !race || race.winner || held) return;
    // A side card just turned over: a longer pause while its backers give out sips.
    const turned = race.last?.kind === 'side' && (!!race.pending || race.last.effect === 'still');
    const sideWithBackers = turned && players.some((p) => bets[p.id] === (race.last as { by: Suit }).by);
    const id = window.setTimeout(() => go(), sideWithBackers || race.note === 'through' ? AUTO_MS * 2.5 : AUTO_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, race, held]);

  // Let the winner cross the line on the track first, then show the result.
  const winner = race?.winner;
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    setFinished(false);
    if (!winner) return;
    setAuto(false);
    celebrate();
    const id = window.setTimeout(() => setFinished(true), 1600);
    return () => window.clearTimeout(id);
  }, [winner]);

  const backers = (suit: Suit) => players.filter((p) => bets[p.id] === suit);
  // The commentator picked in the looks (none for the classic one).
  const calls = CALLS[selectedCosmetic('race-show')];
  const call = (what: 'side' | 'through' | 'lead' | 'win', suit: Suit) => (calls ? t(calls[what], { suit: t(SUIT_NAME[suit]) }) : null);

  /* ---------- Bets ---------- */
  if (!race) {
    const allIn = players.every((p) => bets[p.id]);
    return (
      <div className="bd">
        <div className="bd-head">
          {cup && <span className="kicker">{t('Championship: race {n} of {m}', { n: cup.done + 1, m: cup.rules.races })}</span>}
          <h2 className="bd-title">{t('Place your bets')}</h2>
          {!known && (
            <p className="lead">
              {forPoints
                ? t('Everyone picks a suit and stakes points on it. If its Ace wins, you get double. If not, you lose your stake.')
                : t('Everyone picks a suit and stakes sips on it. If its Ace wins, you give out double. If not, you drink your stake.')}
            </p>
          )}
        </div>

        <div className={`hs-bets${betsSize.w && betsSize.w <= 345 ? ' narrow' : ''}`} ref={betsBox}>
          {players.map((p) => (
            <div key={p.id} className="hs-bet-row">
              <span className="bd-avatar xs" style={{ background: p.color }}>
                <Avatar name={p.name} color={p.color} photo={p.photo} />
              </span>
              <span className="hs-bet-name">{p.name}</span>
              <span className="hs-stake" role="group" aria-label={t('Stake of {name}', { name: p.name })}>
                <button type="button" className="hs-stake-btn" aria-label={t('Fewer sips')} disabled={stake(p) <= STAKE_MIN} onClick={() => changeStake(p, -1)}>
                  −
                </button>
                <span className="hs-stake-num" aria-live="polite" aria-label={unit(stake(p))}>
                  {stake(p)}
                  {forPoints ? <Glyph name="star" /> : <RowIcon name="cheers" />}
                </span>
                <button type="button" className="hs-stake-btn" aria-label={t('More sips')} disabled={stake(p) >= maxStake} onClick={() => changeStake(p, 1)}>
                  +
                </button>
              </span>
              <span className="hs-bet-suits">
                {SUITS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`hs-suit${RED(s) ? ' red' : ''}${bets[p.id] === s ? ' on' : ''}`}
                    aria-label={t(SUIT_NAME[s])}
                    aria-pressed={bets[p.id] === s}
                    onClick={() => {
                      sfx.tick();
                      buzz(8);
                      setBets({ ...bets, [p.id]: s });
                    }}
                  >
                    <SuitIcon suit={s} />
                  </button>
                ))}
              </span>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="text-btn random-btn"
          onClick={() => setBets(Object.fromEntries(players.map((p) => [p.id, bets[p.id] ?? pick(SUITS)])))}
        >
          {t('Random for the rest')}
        </button>

        {/* A Championship keeps its settings until its last race. */}
        {cup ? <p className="nf-opt-note on">{modeText(cup.rules)}</p> : <RulesPanel setup={setup} onChange={setSetup} />}

        <div className="sticky-action">
          <BigButton size="xl" disabled={!allIn} onClick={start}>
            {allIn ? t('And they’re off') : t('Everyone needs a horse')}
          </BigButton>
        </div>
      </div>
    );
  }

  /** The race starts: Premium checked now (a Championship plays on with what it started with). */
  function start() {
    const may = (id: Parameters<typeof unlocked>[0]) => unlocked(id, getEntitlements());
    // A Championship goes on only while Premium does (checked before every race, as in the other games).
    const going = cup && may('horse-race.modes') ? cup : null;
    if (cup && !going) setCup(null);
    const r = going ? allowedRace(going.rules, may) : allowedRace(setup.rules, may);
    if (!going && r.mode === 'championship') setCup({ rules: r, done: 0, totals: {} });
    setInPlay(r);
    setRace(newRace(r.rows, undefined, SUITS.filter((s) => players.some((p) => bets[p.id] === s)), { sides: r.sides, mystery: r.mode === 'mystery' }));
  }

  function go() {
    if (!race || race.winner) return;
    const next = step(race);
    // The pop for the side card being turned over (not again when its Ace moves).
    if ((next.last?.kind === 'side' && next.last !== race.last) || next.note === 'through') {
      sfx.pop();
      buzz([30, 30, 30]);
    } else {
      sfx.tick();
      buzz(10);
    }
    setRace(next);
  }

  /* ---------- The finish ---------- */
  if (race.winner && finished) {
    const win = race.winner;
    const winners = backers(win);
    const losers = players.filter((p) => bets[p.id] !== win);
    // Points: what each bet brought (rows given out included); in a Championship, added to the totals.
    const got = (p: Player) => racePoints(race, bets[p.id], stake(p));
    const totals = cup ? Object.fromEntries(players.map((p) => [p.id, (cup.totals[p.id] ?? 0) + got(p)])) : null;
    const cupOver = !!cup && cup.done + 1 >= cup.rules.races;
    const tally = (title: string, list: Player[], n: (p: Player) => number, signed = false) => (
      <section className="panel">
        <h3 className="section-title">{title}</h3>
        <div className="ftd-tally">
          {list
            .map((p) => ({ p, n: n(p) }))
            .sort((a, b) => b.n - a.n)
            .map(({ p, n }) => (
              <div key={p.id} className="ftd-tally-row">
                <span className="bd-avatar xs" style={{ background: p.color }}>
                  <Avatar name={p.name} color={p.color} photo={p.photo} />
                </span>
                <span className="ftd-tally-name">{p.name}</span>
                <span className={`hs-tally-suit${RED(bets[p.id]) ? ' red' : ''}`}>
                  <SuitIcon suit={bets[p.id]} />
                </span>
                <span className="ftd-tally-num">{signed ? `${n > 0 ? '+' : ''}${points(n)}` : sips(n)}</span>
              </div>
            ))}
        </div>
      </section>
    );
    return (
      <div className="bd hs-finish">
        <Finished game="horse-race" end />
        <div className="hs-finish-scroll">
        <div className="bd-head center">
          <span className="kicker">{t('Photo finish')}</span>
          <span className="hs-finish-card">
            <Winner suit={win} look={selectedCosmetic('race-figure')} />
          </span>
          <h2 className="bd-title big">{t('{suit} wins', { suit: t(SUIT_NAME[win]) })}</h2>
          <p className="lead">
            {forPoints
              ? winners.length
                ? t('{names} bet right and get double.', { names: winners.map((p) => p.name).join(' & ') })
                : t('Nobody bet on it. Everyone loses their stake.')
              : winners.length
                ? t('{names} bet right and give out double.', { names: winners.map((p) => p.name).join(' & ') })
                : t('Nobody bet on it. Everyone drinks')}
          </p>
          {call('win', win) && <p className="hs-call">{call('win', win)}</p>}
        </div>
        {forPoints ? (
          tally(t('Points'), players, got, true)
        ) : (
          <>
            {winners.length > 0 && tally(t('Give out'), winners, (p) => winnings(stake(p)))}
            {losers.length > 0 && tally(t('Drink up'), losers, stake)}
            {!known && <p className="fine-print">{t('Winners give out twice their stake, everyone else drinks theirs.')}</p>}
          </>
        )}
        {cup && totals && <Standings names={players.map((p) => p.name)} score={players.map((p) => totals[p.id])} best="high" played={cup.done + 1} games={cup.rules.races} unit={(n) => points(n)} />}
        </div>
        {cup && !cupOver ? (
          <EndActions
            again={() => {
              setCup({ ...cup, done: cup.done + 1, totals: totals! });
              setRace(null);
            }}
            againLabel={t('Next race')}
            exit={exit}
          />
        ) : (
          <EndActions
            again={() => {
              setCup(null);
              setRace(null);
            }}
            exit={exit}
          />
        )}
      </div>
    );
  }

  /* ---------- The race ---------- */
  const s = race.last;
  const sideBackers = s?.kind === 'side' ? backers(s.by) : [];
  const suitName = s ? t(SUIT_NAME[s.card.suit]) : '';
  const effect = s?.kind === 'side' ? s.effect : undefined;
  const top = leaders(race);
  const commentary = !s
    ? null
    : race.note === 'through'
      ? call('through', s.card.suit)
      : s.kind === 'side'
        ? call('side', s.card.suit)
        : top.length === 1 && top[0] === s.card.suit && race.pos[s.card.suit] > 1
          ? call('lead', s.card.suit)
          : null;

  return (
    <div className="hs fill" style={{ '--rows': race.rows } as CSSProperties}>
      <div className="hs-track-wrap">
        <Track race={race} backers={backers} />
      </div>

      <div className="hs-now">
        {s ? (
          <>
            <span className={`hs-now-card${s.kind === 'side' ? ' side' : ''}`} key={race.log.length}>
              <PlayingCard card={s.card} size="md" />
            </span>
            <span className="hs-now-text">
              <span className="hs-now-title">
                {s.kind === 'side'
                  ? effect
                    ? t('Row {row}: mystery card', { row: s.row })
                    : t('Row {row}: side card', { row: s.row })
                  : race.note === 'through'
                    ? t('{suit} is through', { suit: suitName })
                    : race.note === 'done'
                      ? t('{suit} is through already', { suit: suitName })
                      : t('{suit} moves up', { suit: suitName })}
              </span>
              <span className="hs-now-sub">
                {effect && <>{t(EFFECT_TEXT[effect], { suit: suitName })} </>}
                {s.kind === 'side' && sideBackers.length
                  ? forPoints
                    ? t('{names} get {points}', { names: sideBackers.map((p) => p.name).join(' & '), points: points(sipsForRow(s.row)) })
                    : sipsForRow(s.row) === 1
                      ? t('{names} give out {n} sip', { names: sideBackers.map((p) => p.name).join(' & '), n: 1 })
                      : t('{names} give out {n} sips', { names: sideBackers.map((p) => p.name).join(' & '), n: sipsForRow(s.row) })
                  : race.note === 'through'
                    ? s.kind === 'side'
                      ? t('{suit} is through. Nobody bet on it, so the race goes on.', { suit: suitName })
                      : t('Nobody bet on it, so the race goes on.')
                    : race.note === 'done'
                      ? s.kind === 'side'
                        ? t('{suit} is through already', { suit: suitName })
                        : t('Nothing moves.')
                      : s.kind === 'side'
                        ? effect
                          ? null
                          : t('{suit} moves up', { suit: suitName })
                        : !known && race.log.length < 3
                          ? t('The first Ace into a row turns its side card over.')
                          : null}
              </span>
              {commentary && <span className="hs-call">{commentary}</span>}
            </span>
          </>
        ) : (
          <span className="hs-now-text">
            <span className="hs-now-title">{t('On your marks…')}</span>
            {!known && <span className="hs-now-sub">{t('First past row {n} wins', { n: race.rows })}</span>}
          </span>
        )}
        <DeckCount left={race.deck.length} />
      </div>

      <div className="sticky-action hs-actions">
        <BigButton size="xl" onClick={go} disabled={!!race.winner}>
          {race.pending
            ? t(race.pending.effect ? EFFECT_TEXT[race.pending.effect] : '{suit} moves up', { suit: t(SUIT_NAME[race.pending.suit]) })
            : race.queue.length
              ? t('Turn the side card')
              : t('Next card')}
        </BigButton>
        {/* Switched on, it plays the next card at once; off, it stops before the next one. */}
        <button
          type="button"
          role="switch"
          aria-checked={auto}
          className={`hs-auto${auto ? ' on' : ''}`}
          onClick={() => {
            if (!auto && !held) go();
            setAuto(!auto);
          }}
        >
          <Glyph name={auto ? 'pause' : 'play'} />
          {t('Auto')}
        </button>
      </div>
    </div>
  );
}

/** The track: side cards on the left, one lane per Ace, the finish line on top. */
function Track({ race, backers }: { race: Race; backers: (s: Suit) => Player[] }) {
  const rowsTopDown = Array.from({ length: race.rows }, (_, i) => race.rows - i);
  // Premium looks: horses, cars or dogs in the lanes instead of the Aces (each still in its suit).
  const look = selectedCosmetic('race-figure');
  // A new coat for every racer each race.
  useMemo(newCoats, []);
  return (
    <div className="hs-track">
      <div className="hs-finish-line" aria-hidden />
      {rowsTopDown.map((row) => {
        const side = race.side[row - 1];
        return (
          <div key={row} className="hs-row" style={{ gridRow: race.rows - row + 2 }}>
            <span className="hs-row-num">{row}</span>
            {side ? (
              <span className={`hs-side${side.open ? ' open' : ''}${side.open && side.effect ? ' mystery' : ''}`}>
                {side.open ? <CardFace card={side.card} /> : <span className="pcard-face pcard-back" />}
              </span>
            ) : (
              <span className="hs-side none" aria-hidden />
            )}
          </div>
        );
      })}
      <div className="hs-start" style={{ gridRow: race.rows + 2 }} />
      {SUITS.map((s, lane) => (
        <span
          key={s}
          className={`hs-ace${race.through.includes(s) ? ' through' : ''}`}
          style={
            {
              '--lane': lane,
              // At the start the Ace sits at the top of the start row, above its backers; on the track it's centred in its row.
              // (Moved with transform, not top: the phone slides it without laying out the track again.)
              transform:
                race.pos[s] === 0
                  ? 'translateY(calc(var(--rh) * (var(--rows) + 1) + 4px))'
                  : `translateY(calc(var(--rh) * (var(--rows) + 1 - ${Math.min(race.pos[s], race.rows + 1)}) + (var(--rh) - var(--cw) * 1.4) / 2))`,
            } as CSSProperties
          }
          aria-label={t('{suit}: row {n}', { suit: t(SUIT_NAME[s]), n: race.pos[s] })}
        >
          <Racer suit={s} look={look} />
        </span>
      ))}
      <div className="hs-backers" style={{ gridRow: race.rows + 2 }}>
        {SUITS.map((s) => (
          <span key={s} className="hs-backer-lane">
            {backers(s).map((p) => (
              <span key={p.id} className="hs-backer" style={{ background: p.color }} title={p.name}>
                <Avatar name={p.name} color={p.color} photo={p.photo} />
              </span>
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}
