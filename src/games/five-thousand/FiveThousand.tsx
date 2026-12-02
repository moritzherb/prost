import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import FitText from '../../components/FitText';
import BigButton from '../../components/BigButton';
import NextName from '../../components/NextName';
import Tap from '../../components/Tap';
import { getLang, t, tx } from '../../i18n';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { pick } from '../../lib/random';
import { useCrewButton, usePlaying, useYourTurn } from '../../lib/turn';
import { useApp, type Player } from '../../state/AppState';
import type { GameProps } from '../types';
import Finished from '../../components/Finished';
import {
  canStop,
  gainFor,
  newGame,
  nextTurn,
  roll,
  scoringDice,
  setAside,
  tooMuch,
  rulesOf,
  sideOf,
  type Face,
  type Game,
  type Rules,
} from './logic';
import Avatar from '../../components/Avatar';
import Glyph from '../../components/Glyph';
import Stepper from '../../components/Stepper';
import { load, save } from '../../lib/storage';
import { unlocked, type FeatureId } from '../../premium/catalog';
import Collection from '../../premium/Collection';
import PresetShelf from '../../premium/PresetShelf';
import { Locked } from '../../premium/PremiumLock';
import { listPresets, savePreset } from '../../premium/presets';
import { useEntitlements } from '../../premium/store';
import { allowedRules, cleanRules, DEFAULT_RULES, LIMITS, TEAM_TARGET, teamCounts, teamSeats } from './premium';

const RULES_SPEC = { game: 'five-thousand', kind: 'rules', data: (raw: unknown) => (raw && typeof raw === 'object' ? cleanRules(raw) : null) };

/** Letters on the dice; German poker dice say B (Bube) and D (Dame). */
const FACE_LABEL: Record<Face, string> = { 9: '9', 10: '10', 11: tx('J'), 12: tx('Q'), 13: tx('K'), 14: tx('A') };
const SHAKE_MS = 480;
const EMPTY: Face[] = [];

const fmt = (n: number) => n.toLocaleString(getLang() === 'de' ? 'de-DE' : 'en-US');

export default function FiveThousand({ players, exit }: GameProps) {
  const known = useApp().knows('five-thousand');
  const [starterId, setStarterId] = useState(() => pick(players).id);
  const [g, setG] = useState<Game | null>(null);
  // Who plays this game: the crew as it started (someone added mid-way joins the next one).
  const [roster, setRoster] = useState(players);
  const [picked, setPicked] = useState<number[]>([]);
  // Premium: the rules played to, and team mode (kept for next time; checked again at the start).
  const [rules, setRules] = useState<Rules>(() => cleanRules(load<unknown>('five-thousand-rules', DEFAULT_RULES)));
  const [teams, setTeams] = useState(() => load<number>('five-thousand-teams', 0));
  const [ruleSet, setRuleSet] = useState<string | undefined>();
  const [looks, setLooks] = useState(false);
  const owned = useEntitlements();
  const may = (id: FeatureId) => unlocked(id, owned);
  // Equal teams only: the counts this crew splits into evenly.
  const counts = teamCounts(players.length);
  const teamCount = may('five-thousand.teams') && counts.includes(teams) ? teams : 0;
  const [, bump] = useState(0);
  const changeRules = (r: Rules) => {
    setRules(r);
    save('five-thousand-rules', r);
  };
  // The picked rule set, if the numbers now differ from it: they can be saved into it.
  const pickedSet = ruleSet ? listPresets('five-thousand', 'rules').find((p) => p.id === ruleSet) : undefined;
  const changed = !!pickedSet && JSON.stringify(cleanRules(pickedSet.data)) !== JSON.stringify(rules);
  usePlaying(!!g);
  useCrewButton(g ? null : 'crew');

  /* ---------- Setup: who starts ---------- */
  if (!g) {
    return (
      <div className="bd">
        <div className="bd-head">
          <h2 className="bd-title">{t('Who starts?')}</h2>
          {!known && <p className="lead">{t('Then the cup goes round to the left. First to exactly {n} wins.', { n: fmt(teamCount ? TEAM_TARGET : allowedRules(rules, may).target) })}</p>}
        </div>
        <div className="pick-grid">
          {players.map((p) => (
            <Tap
              key={p.id}
              className={`pick-chip${p.id === starterId ? ' selected' : ''}`}
              style={{ '--chip': p.color } as CSSProperties}
              onClick={() => setStarterId(p.id)}
            >
              <span className="pick-chip-avatar"><Avatar name={p.name} color={p.color} photo={p.photo} /></span>
              <span className="pick-chip-name">{p.name}</span>
              {p.id === starterId && <span className="pick-chip-badge">{t('Starts')}</span>}
            </Tap>
          ))}
        </div>
        <button type="button" className="text-btn" onClick={() => setStarterId(pick(players).id)}>
          {t('Random pick')}
        </button>

        <button type="button" className="text-btn nf-looks" onClick={() => setLooks(true)}>
          {t('Dice & table')}
        </button>
        <Collection open={looks} onClose={() => setLooks(false)} categories={['dice', 'table']} title={t('Dice & table')} />

        <section className="section">
          <h3 className="section-title">{t('Rules')}</h3>
          {may('five-thousand.rules') ? (
            <>
              <div className="panel nf-opts no-rounds">
                <Stepper label={t('Target')} value={teamCount ? TEAM_TARGET : rules.target} min={LIMITS.target.min} max={teamCount ? TEAM_TARGET : LIMITS.target.max} step={LIMITS.target.step} name={fmt} onChange={(target) => !teamCount && changeRules({ ...rules, target })} />
                <Stepper label={t('To get in')} value={rules.entry} min={LIMITS.entry.min} max={LIMITS.entry.max} step={LIMITS.entry.step} name={fmt} onChange={(entry) => changeRules({ ...rules, entry })} />
                <Stepper label={t('Penalty')} value={rules.penalty} min={LIMITS.penalty.min} max={LIMITS.penalty.max} step={LIMITS.penalty.step} name={fmt} onChange={(penalty) => changeRules({ ...rules, penalty })} />
                {teamCount > 0 && <p className="nf-opt-note on">{t('Teams always play to 5,000.')}</p>}
              </div>
              {changed && pickedSet && (
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => {
                    savePreset({ ...pickedSet, data: rules });
                    bump((n) => n + 1);
                  }}
                >
                  {t('Save changes to “{name}”', { name: pickedSet.name })}
                </button>
              )}
              <h3 className="section-title">{t('Your rule sets')}</h3>
              <PresetShelf
                feature="five-thousand.rules"
                spec={RULES_SPEC}
                picked={ruleSet}
                title={t('Rule sets')}
                onPick={(p) => {
                  changeRules(p.data);
                  setRuleSet(p.id);
                }}
                onEdit={(p) => {
                  // A rule set is edited right here: pick it, change the numbers, save it again.
                  if (p) {
                    changeRules(p.data);
                    setRuleSet(p.id);
                  } else {
                    const id = `rules-${Date.now().toString(36)}`;
                    if (savePreset({ v: 1, id, game: 'five-thousand', kind: 'rules', name: t('{target} · in at {entry}', { target: fmt(rules.target), entry: fmt(rules.entry) }), data: rules, updatedAt: Date.now() })) setRuleSet(id);
                  }
                  bump((n) => n + 1);
                }}
              />
            </>
          ) : (
            <Locked feature="five-thousand.rules" locked className="preset-locked">
              <span className="preset-locked-title">{t('Target, entry and penalty')}</span>
            </Locked>
          )}
        </section>

        <section className="section">
          <h3 className="section-title">{t('Teams')}</h3>
          {may('five-thousand.teams') ? (
            counts.length ? (
              <div className="panel nf-opts no-rounds">
                <div className="nf-opt pt-setting" role="radiogroup" aria-label={t('Teams')}>
                  {[0, ...counts].map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={teamCount === n} className={`nf-pill${teamCount === n ? ' on' : ''}`} onClick={() => (setTeams(n), save('five-thousand-teams', n))}>
                      {n ? t('{n} teams', { n }) : t('Off')}
                    </button>
                  ))}
                </div>
                {teamCount > 0 && (
                  <p className="nf-opt-note on">
                    {Array.from({ length: teamCount }, (_, k) => players.filter((_, i) => i % teamCount === k).map((p) => p.name).join(' & ')).join(' · ')}
                  </p>
                )}
              </div>
            ) : (
              <p className="nf-opt-note on">{t('Team mode needs equal teams of two or more: 4, 6, 8 … players.')}</p>
            )
          ) : (
            <Locked feature="five-thousand.teams" locked className="preset-locked">
              <span className="preset-locked-title">{t('Team mode')}</span>
            </Locked>
          )}
        </section>
        <div className="sticky-action">
          <BigButton
            size="xl"
            onClick={() => {
              setRoster(players);
              // Premium rules and teams only with Premium (checked again here, not only in the buttons).
              const seats = teamCount ? teamSeats(players.length, teamCount) : null;
              setG(newGame(players.length, Math.max(0, players.findIndex((p) => p.id === starterId)), { rules: allowedRules(rules, may), ...(seats ? { teams: seats } : {}) }));
            }}
          >
            {t('Let’s go')}
          </BigButton>
        </div>
      </div>
    );
  }

  return (
    <FiveThousandTable
      g={g}
      setG={setG}
      picked={picked}
      setPicked={setPicked}
      players={roster}
      known={known}
      onAgain={() => setG(null)}
      exit={exit}
    />
  );
}

/**
 * The game once it runs. On one phone (`me` left out) the phone goes round. In a room every phone
 * shows the same table and only the player whose turn it is (`me`) rolls and picks.
 */
export function FiveThousandTable({
  g,
  setG,
  picked,
  setPicked,
  players,
  me: seat,
  known,
  onAgain,
  exit,
}: {
  g: Game;
  setG: (g: Game) => void;
  picked: number[];
  setPicked: Dispatch<SetStateAction<number[]>>;
  players: Player[];
  me?: number | null;
  known: boolean;
  /** Back to the start for a new game; left out on phones that can't start one. */
  onAgain?: () => void;
  exit?: () => void;
}) {
  const local = seat === undefined;
  const mine = local || seat === g.current;
  // Each on their own phone: it buzzes when it's yours.
  useYourTurn(!local && mine && !g.end);
  const [shaking, setShaking] = useState(false);
  // After a win the winning roll stays on the table with the big 5000; standings come on a tap.
  const [podium, setPodium] = useState(false);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const won = g.end?.kind === 'won';
  // Confetti, except on the phones of the ones who lost.
  const lost = won && !local && seat != null && seat !== g.current;
  useEffect(() => {
    if (!won) return;
    if (lost) sfx.boo();
    else celebrate();
  }, [won, lost]);
  // A new game (started on another phone) starts without the standings.
  useEffect(() => {
    if (!won) setPodium(false);
  }, [won]);

  const me = players[g.current];
  // Who won: the player, or in team mode the whole team.
  const winner = g.side ? players.filter((_, i) => sideOf(g, i) === sideOf(g, g.current)).map((p) => p.name).join(' & ') : me.name;
  // How the turn ended (not a win: that has the big 5000).
  const ended = g.phase === 'over' && !won ? g.end : null;
  // In team mode the score is the team's (and so is being in).
  const score = g.scores[sideOf(g, g.current)];
  const opened = g.opened[sideOf(g, g.current)];
  const target = rulesOf(g).target;
  const turn = g.turn;

  /* ---------- Someone hit exactly 5000: the standings ---------- */
  if (won && podium) {
    return (
      <div className="bd fk-win">
        <div className="bd-head center">
          <span className="kicker">{t('Exactly {n}', { n: fmt(target) })}</span>
          <span className="bd-avatar xl" style={{ background: me.color }}>
            <Avatar name={me.name} color={me.color} photo={me.photo} />
          </span>
          <h2 className="bd-title big">{g.side ? t('{names} win', { names: winner }) : t('{name} wins', { name: winner })}</h2>
        </div>
        <Standings g={g} players={players} />
        <div className="sticky-action stack">
          {onAgain && (
            <BigButton
              onClick={() => {
                setPodium(false);
                onAgain();
              }}
            >
              {t('Play again')}
            </BigButton>
          )}
          {exit && (
            <BigButton variant="glass" onClick={exit}>
              {t('Back to games')}
            </BigButton>
          )}
          {!onAgain && !exit && <p className="lead center">{t('Waiting for the host to start a new game…')}</p>}
        </div>
      </div>
    );
  }

  /** Shake the cup for a moment, then run the move (which rolls). */
  const shake = (move: (g: Game) => Game) => {
    if (shaking || !mine) return;
    setShaking(true);
    sfx.tick();
    buzz([20, 30, 20, 30, 20]);
    timer.current = window.setTimeout(() => {
      const after = move(g);
      setShaking(false);
      setPicked([]);
      setG(after);
      if (after.phase === 'over') {
        if (after.end?.kind === 'won') return;
        sfx.boo();
        buzz([60, 40, 120]);
      } else sfx.pop();
    }, SHAKE_MS);
  };

  const counts = (f: Face) => turn.roll.filter((x) => x === f).length;
  // A triple is exactly three of a face; it only goes as a whole. Other Kings and Aces count alone.
  const inTriple = (i: number) => counts(turn.roll[i]) === 3;
  const pickable = (i: number) => mine && g.phase === 'choose' && (turn.roll[i] >= 13 || inTriple(i));
  const toggle = (i: number) => {
    if (!pickable(i)) return;
    const f = turn.roll[i];
    sfx.tick();
    buzz(10);
    if (!inTriple(i)) return setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));
    // Picking one die of a triple picks all three.
    const same = turn.roll.map((x, j) => (x === f ? j : -1)).filter((j) => j >= 0);
    setPicked((p) => (p.includes(i) ? p.filter((x) => turn.roll[x] !== f) : [...p.filter((x) => turn.roll[x] !== f), ...same]));
  };
  const pickAll = () => setPicked(turn.roll.map((_, j) => j).filter((j) => pickable(j)));

  const gain = gainFor(g, picked);
  const over = gain != null && tooMuch(g, gain);
  const total = turn.points + (gain ?? 0);
  const left = turn.roll.length - picked.length;
  const exact = gain != null && score + total === target;
  const allGain = gainFor(
    g,
    turn.roll.map((_, j) => j).filter((j) => pickable(j)),
  );

  return (
    <div className="fk fill">
      <Scoreboard g={g} players={players} />

      <div className="kc-status">
        <div className="bd-player">
          <span className="bd-avatar" style={{ background: me.color }}>
            <Avatar name={me.name} color={me.color} photo={me.photo} />
          </span>
          <span className="bd-player-text">
            <span className="bd-player-name">{me.name}</span>
            <span className="bd-player-sub">
              {opened || won ? t('{score} · {left} to go', { score: fmt(score), left: fmt(target - score) }) : t('Not in yet · needs {n}', { n: fmt(rulesOf(g).entry) })}
            </span>
          </span>
        </div>
        <span className="fk-turn-points">
          <span className="fk-turn-num">{fmt(total)}</span>
          <span className="fk-turn-label">{t('this turn')}</span>
        </span>
      </div>

      {g.phase === 'over' && <Finished game="five-thousand" end={won} />}
      <Table
        key={`${g.current}-${turn.rolls}-${g.phase === 'roll' ? 'cup' : 'dice'}`}
        roll={g.phase === 'roll' || shaking ? EMPTY : turn.roll}
        picked={won ? scoringDice(turn.roll) : picked}
        pickable={pickable}
        onTap={toggle}
        cup={g.phase === 'roll' || shaking}
        shaking={shaking}
        dead={g.phase === 'over' && !won}
        hint={g.phase === 'roll' && !known && mine ? t('Tap the cup to roll') : null}
        onCup={() => g.phase === 'roll' && shake(roll)}
        bank={
          g.phase === 'choose' && !shaking && mine
            ? {
                // Below 500 and not in yet: nothing to bank, the button says how far it is.
                text: canStop(g, total) || gain == null ? t('Bank') : t('From {n}', { n: fmt(rulesOf(g).entry) }),
                amount: canStop(g, total) || gain == null ? fmt(total) : t('{n} to go', { n: fmt(rulesOf(g).entry - total) }),
                disabled: gain == null || over || !canStop(g, total),
                onClick: () => {
                  setPicked([]);
                  setG(setAside(g, picked, 'stop'));
                },
              }
            : ended?.kind === 'banked'
              ? // Banked: the points fly in, the button shows the new score.
                { text: t('Bank'), amount: fmt(score), disabled: true, onClick: () => {}, banked: true }
              : null
        }
        coin={ended?.kind === 'banked' ? `+${fmt(ended.gained)}` : null}
        stamp={ended ? <TurnStamp g={g} name={me.name} /> : null}
      />

      {/*
        * Below the table, one row, always the same height, so the table keeps its size the whole
        * game: what's set aside, and while picking what the pick is worth (how a turn ended pops up
        * on the table instead).
        */}
      <div className="fk-below">
        <span className="fk-aside" aria-label={turn.aside.length ? t('Set aside') : undefined}>
          {turn.aside.map((f, i) => (
            <span key={i} className={`fk-die sm${f >= 13 ? ' red' : ''}`}>
              {t(FACE_LABEL[f])}
            </span>
          ))}
        </span>
        {g.phase === 'choose' && mine && (
          <>
            <span className={`fk-pick-info${over ? ' bad' : ''}`}>
              {gain == null
                ? known || turn.aside.length
                  ? t('Pick your dice')
                  : t('Tap Kings, Aces or a triple to set them aside.')
                : over
                  ? t('That’s over {n}. Pick less.', { n: fmt(target) })
                  : t('+{n} points', { n: fmt(gain) })}
            </span>
            {allGain != null && !tooMuch(g, allGain) && picked.length === 0 && (
              <button type="button" className="text-btn" onClick={pickAll}>
                {t('Take all')}
              </button>
            )}
          </>
        )}
      </div>

      {!mine && (g.phase === 'roll' || g.phase === 'choose') && (
        <div className="sticky-action">
          <p className="fk-wait">{t('{name}’s turn', { name: me.name })}</p>
        </div>
      )}

      {g.phase === 'roll' && mine && (
        <div className="sticky-action">
          <BigButton size="xl" onClick={() => shake(roll)} disabled={shaking}>
            {turn.cup === 5 && turn.rolls > 0 ? t('All 5 again') : turn.cup === 1 ? t('Roll 1 die') : t('Roll {n} dice', { n: turn.cup })}
          </BigButton>
        </div>
      )}

      {g.phase === 'choose' && mine && (
        <div className="sticky-action">
          <BigButton size="xl" disabled={gain == null || over || shaking} onClick={() => shake((x) => setAside(x, picked, 'roll'))}>
            {exact ? t('Exactly {n}', { n: fmt(target) }) : gain != null && left === 0 ? t('All 5 back in the cup') : left === 1 ? t('Roll 1 die again') : t('Roll {n} again', { n: Math.max(left, 1) })}
          </BigButton>
        </div>
      )}

      {won && (
        <>
          <div className="fk-burst" aria-live="polite">
            <span className="kicker">{t('Exactly {n}', { n: fmt(target) })}</span>
            <span className="fk-burst-num">{fmt(target)}</span>
            <span className="fk-burst-name">{g.side ? t('{names} win', { names: winner }) : t('{name} wins', { name: winner })}</span>
          </div>
          <div className="sticky-action">
            <BigButton size="xl" onClick={() => setPodium(true)}>
              {t('Show the standings')}
            </BigButton>
          </div>
        </>
      )}

      {g.phase === 'over' && g.end && !won && (local || seat != null) && (
        <div className="sticky-action">
          <BigButton
            size="xl"
            variant="light"
            onClick={() => {
              setPicked([]);
              setG(nextTurn(g));
            }}
          >
            <NextName text={t('Next: {name} →')} name={players[(g.current + 1) % players.length].name} />
          </BigButton>
        </div>
      )}
    </div>
  );
}

/** How a turn ended, stamped onto the table (after the points have flown into the bank). */
function TurnStamp({ g, name }: { g: Game; name: string }) {
  const end = g.end!;
  const score = fmt(g.scores[sideOf(g, g.current)]);
  if (end.kind === 'banked') {
    return (
      <span className="fk-stamp correct">
        <span className="fk-stamp-title">{t('+{n} banked', { n: fmt(end.gained) })}</span>
        <span className="fk-stamp-sub">{end.first ? t('{name} is in with {score}.', { name, score }) : t('{name} now has {score}.', { name, score })}</span>
      </span>
    );
  }
  const lost = end.kind === 'nothing' || end.kind === 'too-much' ? end.lost : 0;
  return (
    <span className="fk-stamp wrong">
      <span className="fk-stamp-emoji">
        <Glyph name={end.kind === 'too-much' ? 'blank' : 'bomb'} />
      </span>
      <span className="fk-stamp-title">{end.kind === 'too-much' ? t('Over {n}', { n: fmt(rulesOf(g).target) }) : t('Nothing')}</span>
      <span className="fk-stamp-sub">
        {end.kind === 'too-much'
          ? t('The roll is worth {value}, you needed {need}.', { value: fmt(end.value), need: fmt(end.need) }) +
            (lost ? ` ${t('{n} points from this turn are gone.', { n: fmt(lost) })}` : '')
          : end.kind === 'nothing' && end.penalty
            ? t('First roll without points: −{n}.', { n: end.penalty })
            : lost
              ? t('{n} points from this turn are gone.', { n: fmt(lost) })
              : t('No King, no Ace, no triple.')}
      </span>
    </span>
  );
}

/** Everyone's score on the way to 5000; the player whose turn it is stands out. */
function Scoreboard({ g, players }: { g: Game; players: GameProps['players'] }) {
  const board = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLDivElement>(null);
  // Bring the player whose turn it is into view. Only the strip scrolls: scrollIntoView
  // would also move the whole page on iPhones.
  useEffect(() => {
    const strip = board.current;
    const chip = current.current;
    if (!strip || !chip) return;
    strip.scrollTo({ left: chip.offsetLeft - (strip.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' });
  }, [g.current]);
  return (
    <div className="fk-board" ref={board}>
      {players.map((p, i) => (
        <div key={p.id} ref={i === g.current ? current : undefined} className={`fk-chip${i === g.current ? ' on' : ''}${g.opened[sideOf(g, i)] ? '' : ' out'}`}>
          <span className="fk-chip-top">
            <span className="bd-avatar xs" style={{ background: p.color }}>
              <Avatar name={p.name} color={p.color} photo={p.photo} />
            </span>
            <span className="fk-chip-score">{fmt(g.scores[sideOf(g, i)])}</span>
          </span>
          <span className="fk-chip-name">{p.name}</span>
          <span className="fk-chip-bar">
            <i style={{ transform: `scaleX(${Math.min(1, g.scores[sideOf(g, i)] / rulesOf(g).target)})` }} />
          </span>
        </div>
      ))}
    </div>
  );
}

function Standings({ g, players }: { g: Game; players: GameProps['players'] }) {
  return (
    <section className="panel">
      <h3 className="section-title">{t('Final scores')}</h3>
      <div className="ftd-tally">
        {g.side
          ? // Team mode: one row per team, its players' names together.
            g.scores
              .map((n, team) => ({ team, n, names: players.filter((_, i) => sideOf(g, i) === team).map((p) => p.name).join(' & ') }))
              .sort((a, b) => b.n - a.n)
              .map(({ team, n, names }) => (
                <div key={team} className="ftd-tally-row">
                  <span className="ftd-tally-name">{names}</span>
                  <span className="ftd-tally-num">{fmt(n)}</span>
                </div>
              ))
          : players
              .map((p, i) => ({ p, n: g.scores[i] }))
              .sort((a, b) => b.n - a.n)
              .map(({ p, n }) => (
                <div key={p.id} className="ftd-tally-row">
                  <span className="bd-avatar xs" style={{ background: p.color }}>
                    <Avatar name={p.name} color={p.color} photo={p.photo} />
                  </span>
                  <span className="ftd-tally-name">{p.name}</span>
                  <span className="ftd-tally-num">{fmt(n)}</span>
                </div>
              ))}
      </div>
    </section>
  );
}

interface Spot {
  x: number;
  y: number;
  rot: number;
}

/** The bank button in the table's bottom-right corner (as in the CSS): its size and distance from the edges. */
const BANK = { size: 19, ofAspect: 0.27, edge: 3, minPx: 58 };
/** The die size (as in the CSS: the smaller of 15% of the table's width and 24% of its height), in % of the table's width. */
const dieSize = (h: number) => Math.min(15, 0.24 * h);

/**
 * Does a die at (x, y) touch the bank button? Everything in % of the table's width; h is the
 * table's height in the same units, px the table's width in pixels.
 */
function onBank(x: number, y: number, h: number, px: number) {
  const r = Math.max((BANK.minPx / Math.max(1, px)) * 100, Math.min(BANK.size, BANK.ofAspect * h)) / 2;
  const cx = 100 - BANK.edge - r;
  const cy = h - BANK.edge - r;
  // Turned a little, a die reaches up to ~0.71 of its size from its middle; plus a small gap.
  return Math.hypot(x - cx, y - cy) < r + dieSize(h) * 0.75 + 3;
}

/**
 * Where the dice land on a table of the given shape (height / width): spread out without
 * touching, each turned a little, never under the bank button. x and y are percentages of the
 * table's width and height.
 */
function scatter(n: number, aspect: number, px: number): Spot[] {
  // Work in units of 1% of the width.
  const h = 100 * aspect;
  const die = dieSize(h);
  const margin = die * 0.85;
  const spots: { x: number; y: number; rot: number }[] = [];
  for (let tries = 0; spots.length < n && tries < 2000; tries++) {
    const s = { x: margin + Math.random() * (100 - 2 * margin), y: margin + Math.random() * (h - 2 * margin), rot: Math.random() * 60 - 30 };
    if (onBank(s.x, s.y, h, px)) continue;
    if (spots.every((o) => Math.hypot(o.x - s.x, o.y - s.y) > die * 1.45)) spots.push(s);
  }
  // Very unlucky? Fall back to a row along the top.
  while (spots.length < n) spots.push({ x: 12 + spots.length * 19, y: margin, rot: 0 });
  return spots.map((s) => ({ x: s.x, y: (s.y / h) * 100, rot: s.rot }));
}

/** Would any of these dice lie under the bank button on a table of this shape? */
const anyOnBank = (spots: Spot[], aspect: number, px: number) => spots.some((s) => onBank(s.x, s.y * aspect, 100 * aspect, px));

/** The table: the cup before a roll, the rolled dice after. Tap dice to set them aside. */
function Table({
  roll,
  picked,
  pickable,
  onTap,
  cup,
  shaking,
  dead,
  hint,
  onCup,
  bank,
  coin,
  stamp,
}: {
  roll: Face[];
  picked: number[];
  pickable: (i: number) => boolean;
  onTap: (i: number) => void;
  cup: boolean;
  shaking: boolean;
  dead: boolean;
  hint: string | null;
  onCup: () => void;
  /** The stop-and-bank button in the table's corner (while picking; after banking it shows the new score). */
  bank: { text: string; amount: string; disabled: boolean; onClick: () => void; banked?: boolean } | null;
  /** Points just banked: they fly from the middle of the table into the bank. */
  coin: string | null;
  /** How the turn ended, over the table. */
  stamp: ReactNode;
}) {
  const dice = useRef<HTMLDivElement>(null);
  // The table takes whatever room the screen has, so the dice are spread out once its shape is known.
  const [spots, setSpots] = useState<Spot[]>([]);
  const aspectOf = (box: HTMLElement) => box.offsetHeight / Math.max(1, box.offsetWidth);
  useLayoutEffect(() => {
    const box = dice.current;
    if (box) setSpots(scatter(roll.length, aspectOf(box), box.offsetWidth));
  }, [roll]);
  // The table can change shape after the roll (a row appearing below it). If that brings a die
  // under the bank button, the dice move (without tumbling again), so every die stays tappable.
  const settled = useRef(false);
  useEffect(() => {
    const box = dice.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      setSpots((cur) => {
        if (cur.length !== roll.length || !anyOnBank(cur, aspectOf(box), box.offsetWidth)) return cur;
        settled.current = true;
        return scatter(roll.length, aspectOf(box), box.offsetWidth);
      });
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, [roll]);
  // Dice tumble out of the cup (in the middle) to where they land.
  useLayoutEffect(() => {
    const box = dice.current;
    if (settled.current) {
      settled.current = false;
      return;
    }
    if (!box || !roll.length || spots.length !== roll.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    box.querySelectorAll<HTMLElement>('.fk-die').forEach((el, i) => {
      const s = spots[i];
      const dx = ((50 - s.x) / 100) * w;
      const dy = ((55 - s.y) / 100) * h;
      el.animate(
        [
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${s.rot + 400}deg) scale(0.4)`, opacity: 0 },
          { opacity: 1, offset: 0.25 },
          { transform: `translate(-50%, -50%) rotate(${s.rot}deg) scale(1)` },
        ],
        { duration: 620, delay: i * 45, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.15)', fill: 'backwards' },
      );
    });
  }, [roll, spots]);

  return (
    <div className={`fk-table${dead ? ' dead' : ''}`} ref={dice}>
      {spots.length === roll.length &&
        roll.map((f, i) => (
        <button
          key={i}
          type="button"
          className={`fk-die${f >= 13 ? ' red' : ''}${picked.includes(i) ? ' picked' : ''}${!dead && !pickable(i) ? ' dull' : ''}`}
          style={{ left: `${spots[i].x}%`, top: `${spots[i].y}%`, '--rot': `${spots[i].rot}deg` } as CSSProperties}
          disabled={!pickable(i)}
          aria-pressed={picked.includes(i)}
          onClick={() => onTap(i)}
        >
          {t(FACE_LABEL[f])}
        </button>
      ))}
      {bank && (
        <Tap className={`fk-bank${bank.banked ? ' banked' : ''}`} disabled={bank.disabled} onClick={bank.onClick} ariaLabel={`${bank.text} ${bank.amount}`}>
          {/* Laid out in a box of its own (Safari lays a button's own content out its own way), sized
              to the circle, the text in it sized to the circle too; still too long, it gets smaller. */}
          <span className="fk-bank-in">
            <span className="fk-bank-icon" aria-hidden>
              <Glyph name="coins" />
            </span>
            <FitText className="fk-bank-text" min={0.5}>
              {bank.text}
            </FitText>
            <FitText className="fk-bank-amount" min={0.5}>
              {bank.amount}
            </FitText>
          </span>
        </Tap>
      )}
      {coin && (
        <span className="fk-coin" aria-hidden>
          {coin}
        </span>
      )}
      {stamp}
      {cup && (
        <button type="button" className={`fk-cup${shaking ? ' shaking' : ''}`} aria-label={t('Roll the dice')} onClick={onCup}>
          <svg viewBox="0 0 100 110" aria-hidden>
            <path className="fk-cup-body" d="M14 14h72l-9 88H23z" />
            <ellipse className="fk-cup-rim" cx="50" cy="14" rx="36" ry="9" />
            <ellipse className="fk-cup-hole" cx="50" cy="14" rx="29" ry="5.5" />
            <path className="fk-cup-stitch" d="M19 30h62M23 88h54" />
          </svg>
          {hint && <span className="fk-cup-hint">{hint}</span>}
        </button>
      )}
    </div>
  );
}
