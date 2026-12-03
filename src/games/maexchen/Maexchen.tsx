import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react';
import Glyph from '../../components/Glyph';
import Stepper from '../../components/Stepper';
import { load, save } from '../../lib/storage';
import { unlocked, type FeatureId } from '../../premium/catalog';
import Collection from '../../premium/Collection';
import PresetShelf from '../../premium/PresetShelf';
import { Locked } from '../../premium/PremiumLock';
import { savePreset } from '../../premium/presets';
import { useEntitlements } from '../../premium/store';
import { allowedHouse, allowedScoring, cleanHouse, DEFAULT_HOUSE, LIMITS, loss, standing, type House, type Scoring } from './premium';

const HOUSE_SPEC = { game: 'maexchen', kind: 'house', data: (raw: unknown) => (raw && typeof raw === 'object' ? cleanHouse(raw) : null) };
import BigButton from '../../components/BigButton';
import Sheet from '../../components/Sheet';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { buzz, sfx } from '../../lib/fx';
import { pick } from '../../lib/random';
import { useCrewButton, useTurnBubble } from '../../lib/turn';
import { useApp } from '../../state/AppState';
import type { GameProps } from '../types';
import { allowedAfter, announce, believe, isDouble, MAEXCHEN, newRound, peek, reveal, shake, valueOf, VALUES, type Round, type Value } from './logic';
import Finished from '../../components/Finished';
import Avatar from '../../components/Avatar';

const SHAKE_MS = 650;
/** When the verdict lands after the cup is lifted (matches the CSS). */
const STAMP_MS = 450;

export default function Maexchen({ players }: GameProps) {
  const known = useApp().knows('maexchen');
  const [starterId, setStarterId] = useState(() => pick(players).id);
  const [r, setR] = useState<Round | null>(null);
  // Premium: house rules and how a game is scored (kept for next time; checked again at the start).
  const [house, setHouse] = useState<House>(() => cleanHouse(load<unknown>('maexchen-house', DEFAULT_HOUSE)));
  const [scoring, setScoring] = useState<unknown>(() => load<unknown>('maexchen-scoring', { kind: 'sips' }));
  const [houseSet, setHouseSet] = useState<string | undefined>();
  const [looks, setLooks] = useState(false);
  const owned = useEntitlements();
  const may = (id: FeatureId) => unlocked(id, owned);
  const shownScoring = allowedScoring(scoring, may);
  const [match, setMatch] = useState<{ house: House; scoring: Scoring; tally: Record<string, number>; rounds: number; out: string[] } | null>(null);
  const [result, setResult] = useState<string[] | null>(null);
  useCrewButton(r || result ? null : 'crew');
  const changeHouse = (h: House) => {
    setHouse(h);
    save('maexchen-house', h);
  };
  const changeScoring = (s: Scoring) => {
    setScoring(s);
    save('maexchen-scoring', s);
  };
  // Who still plays (lives: the ones out sit the rest out).
  const active = match ? players.filter((p) => !match.out.includes(p.id)) : players;

  const start = () => {
    setMatch({ house: allowedHouse(house, may), scoring: allowedScoring(scoring, may), tally: {}, rounds: 0, out: [] });
    setResult(null);
    setR(newRound(Math.max(0, players.findIndex((p) => p.id === starterId))));
  };

  /** A round is over: count it (points, lives, tournament), then the next one or the end. */
  const roundOver = (loserSeat: number, cost: number) => {
    if (!match) return;
    const loser = active[loserSeat];
    const tally = loss(match.tally, loser.id, cost, match.scoring);
    const rounds = match.rounds + 1;
    const st = standing(tally, players.map((p) => p.id), match.scoring, rounds);
    const next = { ...match, tally, rounds, out: st.out };
    setMatch(next);
    if (st.over) {
      setR(null);
      setResult(st.winners);
      return;
    }
    const still = players.filter((p) => !st.out.includes(p.id));
    // The loser starts the next round (if still in; else the next one still in).
    const from = players.findIndex((p) => p.id === loser.id);
    const starter = still.includes(loser) ? loser : players.slice(from + 1).concat(players.slice(0, from)).find((p) => still.includes(p))!;
    setR(newRound(still.indexOf(starter)));
  };

  if (result && match) {
    const unit = (n: number) => (match.scoring.kind === 'lives' ? t('{n} lives lost', { n }) : t('{n} penalty points', { n }));
    return (
      <div className="bd">
        <div className="bd-head center">
          <span className="kicker">{match.scoring.kind === 'tournament' ? t('Tournament over') : t('Game over')}</span>
          <h2 className="bd-title big">{result.length === 1 ? t('{name} wins', { name: players.find((p) => p.id === result[0])!.name }) : t('A tie')}</h2>
        </div>
        <section className="panel">
          <div className="ftd-tally">
            {[...players]
              .sort((a, b) => (match.tally[a.id] ?? 0) - (match.tally[b.id] ?? 0))
              .map((p) => (
                <div key={p.id} className="ftd-tally-row">
                  <span className="bd-avatar xs" style={{ background: p.color }}>
                    <Avatar name={p.name} color={p.color} photo={p.photo} />
                  </span>
                  <span className="ftd-tally-name">{p.name}</span>
                  <span className="ftd-tally-num">{result.includes(p.id) ? <Glyph name="trophy" /> : unit(match.tally[p.id] ?? 0)}</span>
                </div>
              ))}
          </div>
        </section>
        <div className="sticky-action stack">
          <BigButton onClick={start}>{t('Play again')}</BigButton>
          <BigButton variant="glass" onClick={() => setResult(null)}>
            {t('Change the rules')}
          </BigButton>
        </div>
      </div>
    );
  }

  if (!r) {
    return (
      <div className="bd">
        <div className="bd-head">
          <h2 className="bd-title">{t('Who starts?')}</h2>
          {!known && <p className="lead">{t('Then the cup goes round to the left. Lie well, doubt better.')}</p>}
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
          <h3 className="section-title">{t('House rules')}</h3>
          {may('maexchen.house-rules') ? (
            <>
              <div className="panel nf-opts no-rounds">
                <Pills label={t('Shake once more, blind')} options={[true, false]} value={house.blindShake} names={{ true: t('Allowed'), false: t('Not allowed') }} onPick={(blindShake) => changeHouse({ ...house, blindShake })} />
                <Pills label={t('The same value again')} options={[false, true]} value={house.equalAllowed} names={{ false: t('Has to be higher'), true: t('Allowed') }} onPick={(equalAllowed) => changeHouse({ ...house, equalAllowed })} />
                <Pills label={t('A lost Mäxchen')} options={[2, 1]} value={house.maexchenCost} names={{ 2: t('Counts double'), 1: t('Counts once') }} onPick={(maexchenCost) => changeHouse({ ...house, maexchenCost })} />
              </div>
              <PresetShelf
                feature="maexchen.house-rules"
                spec={HOUSE_SPEC}
                picked={houseSet}
                title={t('House rules')}
                onPick={(p) => {
                  changeHouse(p.data);
                  setHouseSet(p.id);
                }}
                onEdit={(p) => {
                  if (p) {
                    changeHouse(p.data);
                    setHouseSet(p.id);
                    return;
                  }
                  const id = `house-${Date.now().toString(36)}`;
                  if (savePreset({ v: 1, id, game: 'maexchen', kind: 'house', name: t('Our house rules'), data: house, updatedAt: Date.now() })) setHouseSet(id);
                }}
              />
            </>
          ) : (
            <Locked feature="maexchen.house-rules" locked className="preset-locked">
              <span className="preset-locked-title">{t('Blind shake, equal values, what a Mäxchen costs')}</span>
            </Locked>
          )}
        </section>

        <section className="section">
          <h3 className="section-title">{t('Playing for')}</h3>
          <div className="seg mx-scoring" role="radiogroup" aria-label={t('Playing for')}>
            <button type="button" role="radio" aria-checked={shownScoring.kind === 'sips'} className={`seg-btn${shownScoring.kind === 'sips' ? ' active' : ''}`} onClick={() => changeScoring({ kind: 'sips' })}>
              <span className="seg-main">{t('Classic')}</span>
            </button>
            {(['points', 'lives', 'tournament'] as const).map((kind) => {
              const feature = kind === 'tournament' ? 'maexchen.tournament' : 'maexchen.scoring';
              const name = { points: t('Points'), lives: t('Lives'), tournament: t('Tournament') }[kind];
              const pickIt = () => changeScoring(kind === 'points' ? { kind, limit: 10 } : kind === 'lives' ? { kind, lives: 3 } : { kind, rounds: 10 });
              return may(feature) ? (
                <button key={kind} type="button" role="radio" aria-checked={shownScoring.kind === kind} className={`seg-btn${shownScoring.kind === kind ? ' active' : ''}`} onClick={pickIt}>
                  <span className="seg-main">{name}</span>
                </button>
              ) : (
                <Locked key={kind} feature={feature} locked radio className="seg-btn" label={name}>
                  <span className="seg-main">{name}</span>
                </Locked>
              );
            })}
          </div>
          {shownScoring.kind === 'points' && <Stepper label={t('Out at')} value={shownScoring.limit} min={LIMITS.points.min} max={LIMITS.points.max} name={(n) => t('{n} penalty points', { n })} onChange={(limit) => changeScoring({ kind: 'points', limit })} />}
          {shownScoring.kind === 'lives' && <Stepper label={t('Lives')} value={shownScoring.lives} min={LIMITS.lives.min} max={LIMITS.lives.max} name={String} onChange={(lives) => changeScoring({ kind: 'lives', lives })} />}
          {shownScoring.kind === 'tournament' && <Stepper label={t('Rounds')} value={shownScoring.rounds} min={LIMITS.rounds.min} max={LIMITS.rounds.max} name={String} onChange={(rounds) => changeScoring({ kind: 'tournament', rounds })} />}
          <p className="nf-opt-note on">
            {shownScoring.kind === 'sips'
              ? t('Who loses a round drinks, as always.')
              : shownScoring.kind === 'points'
                ? t('A lost round is a penalty point (a Mäxchen counts as set above). Who reaches the limit ends the game: the fewest points win.')
                : shownScoring.kind === 'lives'
                  ? t('A lost round costs a life. Out of lives, out of the game: the last one in wins.')
                  : t('Penalty points over a set number of rounds: the fewest win.')}
          </p>
        </section>

        <div className="sticky-action">
          <BigButton size="xl" onClick={start}>
            {t('Let’s go')}
          </BigButton>
        </div>
      </div>
    );
  }

  return (
    <>
      {match && match.scoring.kind !== 'sips' && (
        <p className="mx-tally" aria-live="polite">
          {match.scoring.kind === 'tournament' && <span>{t('Round {n} of {of}', { n: match.rounds + 1, of: match.scoring.rounds })} · </span>}
          {players.map((p, i) => (
            <span key={p.id} className={match.out.includes(p.id) ? 'out' : ''}>
              {i ? ' · ' : ''}
              {p.name} {match.scoring.kind === 'lives' ? `♥${Math.max(0, (match.scoring as { lives: number }).lives - (match.tally[p.id] ?? 0))}` : match.tally[p.id] ?? 0}
            </span>
          ))}
        </p>
      )}
      <MaexchenTable r={r} setR={setR} players={active} known={known} house={match?.house ?? DEFAULT_HOUSE} onRoundOver={match && match.scoring.kind !== 'sips' ? roundOver : undefined} />
    </>
  );
}

/** One house-rule choice: its name, then its choices as pills. */
function Pills<T extends string | number | boolean>({ label, options, value, names, onPick }: { label: string; options: T[]; value: T; names: Record<string, string>; onPick: (v: T) => void }) {
  return (
    <div className="nf-opt pt-setting" role="radiogroup" aria-label={label}>
      <span className="nf-opt-label">{label}</span>
      {options.map((o) => (
        <button key={String(o)} type="button" role="radio" aria-checked={value === o} className={`nf-pill${value === o ? ' on' : ''}`} onClick={() => onPick(o)}>
          {names[String(o)]}
        </button>
      ))}
    </div>
  );
}

function MaexchenTable({
  r,
  setR,
  players,
  known,
  house,
  onRoundOver,
}: {
  r: Round;
  setR: (r: Round) => void;
  players: GameProps['players'];
  known: boolean;
  house: House;
  /** Points, lives, tournament: the round is counted there (else a new round starts right here). */
  onRoundOver?: (loserSeat: number, cost: number) => void;
}) {
  const n = players.length;
  const [shaking, setShaking] = useState(false);
  // Holding the cup up to look under it.
  const [lifted, setLifted] = useState(false);
  const [picking, setPicking] = useState(false);
  const [choice, setChoice] = useState<Value | null>(null);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const claim = r.claim;
  const next = (r.turn + 1) % n;
  // Whoever decides now: in 'pass' the next player (believe or lift), otherwise the one at turn.
  const who = players[r.phase === 'pass' ? next : r.verdict ? r.verdict.loser : r.turn];
  useTurnBubble(who);
  const open = r.phase === 'reveal';
  const mustLift = r.phase === 'pass' && claim?.value === MAEXCHEN;
  // Rounds go on and on: the game counts once a first round is decided.
  const [decided, setDecided] = useState(false);
  useEffect(() => {
    if (r.verdict) setDecided(true);
  }, [r.verdict]);

  /** Shake cup and coaster together for a moment, then the dice are rolled. */
  const doShake = (base: Round = r) => {
    if (shaking) return;
    setLifted(false);
    setShaking(true);
    buzz([20, 40, 20, 40, 20, 40, 30]);
    sfx.roll();
    timer.current = window.setTimeout(() => {
      setShaking(false);
      setR(shake(base, Math.random, house));
      sfx.pop();
    }, SHAKE_MS);
  };

  const lookDown = () => {
    if (r.phase !== 'look' || shaking) return;
    if (r.blind) {
      buzz([30, 30, 30]);
      return;
    }
    setLifted(true);
    buzz(8);
    if (!r.peeked) setR(peek(r));
  };
  const lookUp = () => setLifted(false);

  const allowed = allowedAfter(claim?.value ?? null, house);
  // What is really under the cup, as far as the player knows (nothing after a blind shake).
  const realValue = r.peeked && !r.blind ? valueOf(r.dice) : null;

  const doAnnounce = () => {
    if (choice == null) return;
    setPicking(false);
    setLifted(false);
    sfx.pop();
    buzz();
    setR(announce(r, choice, house));
    setChoice(null);
  };

  /** Believed: the cup goes to the next player and shakes right away. */
  const doBelieve = () => {
    const next = believe(r, n);
    if (next === r) return;
    setR(next);
    doShake(next);
  };

  const doReveal = () => {
    const out = reveal(r, n, house);
    setR(out);
    // The cup flies off first, then the verdict lands like a stamp.
    timer.current = window.setTimeout(() => {
      if (out.verdict?.truth) sfx.boo();
      else sfx.tada();
      buzz([60, 40, 120]);
    }, STAMP_MS);
  };

  // What to do now, on the table (the player row only says who).
  const hint =
    r.phase === 'shake'
      ? shaking
        ? null
        : claim
          ? t('Believed it: now beat {value}', { value: label(claim.value) })
          : t('Tap the cup to shake')
      : r.phase === 'look'
        ? r.blind
          ? t('Shaken blind: no more looking, announce something')
          : lifted
            ? null
            : r.peeked
              ? house.blindShake
                ? t('Announce, or shake once more blind')
                : t('Announce something')
              : t('Hold the cup to look under it')
        : null;

  return (
    <div className="mx fill">
      {decided && <Finished game="maexchen" />}
      {/* Who lost the round stays up even on a clean table (class verdict). */}
      <div className={`mx-status${r.phase === 'reveal' && r.verdict ? ' verdict' : ''}`}>
        <div className="bd-player">
          <span className="bd-avatar" style={{ background: who.color }}>
            <Avatar name={who.name} color={who.color} photo={who.photo} />
          </span>
          <span className="bd-player-text">
            <span className="bd-player-name">{who.name}</span>
            <span className="bd-player-sub">
              {r.phase === 'reveal' && r.verdict ? t('loses the round') : t('your turn')}
            </span>
          </span>
        </div>
        {/* Once the cup is lifted the table says what was announced, so the corner doesn't. */}
        {!(r.phase === 'reveal' && r.verdict) && <div className="mx-claim" aria-live="polite">
          <span className="mx-claim-label">{claim ? (r.phase === 'pass' || r.phase === 'reveal' ? t(claim.blind && r.phase === 'pass' ? '{name} says (blind)' : '{name} says', { name: players[claim.by].name }) : t('To beat')) : t('New round')}</span>
          {claim ? <ValueText v={claim.value} /> : <span className="mx-claim-any">{t('Anything')}</span>}
        </div>}
      </div>

      <div className={`mx-table${open && r.verdict ? (r.verdict.truth ? ' wrong' : ' right') : ''}`}>
        {hint && (
          <span key={hint} className={`mx-hint${r.blind && r.phase === 'look' ? ' warn' : ''}`}>
            {hint}
          </span>
        )}
        {r.phase === 'pass' && (
          <span className="mx-handoff" key={next} style={{ '--who': who.color } as CSSProperties}>
            <span className="mx-handoff-avatar" style={{ background: who.color }}>
              <Avatar name={who.name} color={who.color} photo={who.photo} />
            </span>
            <span className="mx-handoff-text">{t('Hand the phone to {name}', { name: who.name })}</span>
            <span className="mx-handoff-sub">{mustLift ? t('Mäxchen: you have to lift the cup') : t('believe it or lift the cup?')}</span>
            {claim?.blind && <span className="mx-handoff-blind">{t('{name} shook it blind and never looked', { name: players[claim.by].name })}</span>}
          </span>
        )}
        <div className={`mx-rig${shaking ? ' shaking' : ''}`}>
          <Coaster />
          <span className="mx-dice">
            <Die n={r.dice[0]} />
            <Die n={r.dice[1]} />
          </span>
          <button
            type="button"
            className={`mx-cup${lifted ? ' lifted' : ''}${open ? ' off' : ''}`}
            aria-label={r.phase === 'shake' ? t('Shake the cup') : r.phase === 'look' && !r.blind ? t('Hold to look under the cup') : t('Dice cup')}
            disabled={!(r.phase === 'shake' || r.phase === 'look')}
            onClick={() => r.phase === 'shake' && doShake()}
            onPointerDown={(e) => {
              if (r.phase !== 'look') return;
              e.currentTarget.setPointerCapture?.(e.pointerId);
              lookDown();
            }}
            onPointerUp={lookUp}
            onPointerCancel={lookUp}
            onLostPointerCapture={lookUp}
            onKeyDown={(e) => {
              if (r.phase === 'look' && (e.key === ' ' || e.key === 'Enter')) {
                e.preventDefault();
                if (lifted) lookUp();
                else lookDown();
              }
            }}
            onContextMenu={(e) => e.preventDefault()}
          >
            <Cup />
          </button>
        </div>
        {open && r.verdict && claim && (
          // Told from the one who lifted the cup (it's their phone now): right if it was a lie.
          <div className={`mx-verdict${r.verdict.truth ? ' wrong' : ' right'}`} role="status">
            <span className="mx-stamp">{r.verdict.truth ? t('You were wrong') : t('You were right')}</span>
            <span className="mx-verdict-sub">
              {r.verdict.truth ? t('{name} told the truth', { name: players[claim.by].name }) : t('{name} lied', { name: players[claim.by].name })}
            </span>
            <span className="mx-compare">
              <span className="mx-compare-cell">
                <span className="mx-compare-label">{t('Announced')}</span>
                <ValueText v={claim.value} />
              </span>
              <span className="mx-compare-cell actual">
                <span className="mx-compare-label">{t('Under the cup')}</span>
                <ValueText v={valueOf(r.dice)} />
              </span>
            </span>
          </div>
        )}
      </div>

      <div className="sticky-action stack mx-actions">
        {r.phase === 'shake' && (
          <>
            <span className="mx-slot" />
            <BigButton onClick={() => doShake()} disabled={shaking}>
              {t('Shake')}
            </BigButton>
          </>
        )}
        {r.phase === 'look' && (
          <>
            <BigButton onClick={() => setPicking(true)}>
              {t('Announce…')}
            </BigButton>
            {house.blindShake && (
              <BigButton variant="light" onClick={() => doShake()} disabled={!r.peeked || r.blind || shaking}>
                {r.blind ? t('Shaken blind') : t('Shake once more, blind')}
              </BigButton>
            )}
          </>
        )}
        {r.phase === 'pass' && claim && (
          <>
            {mustLift ? (
              <span className="mx-slot mx-must">{t('Mäxchen. Nothing beats it: lift the cup.')}</span>
            ) : (
              <BigButton onClick={doBelieve}>{t('Believe it and shake')}</BigButton>
            )}
            <BigButton variant="danger" onClick={doReveal}>
              {t('Lift the cup')}
            </BigButton>
          </>
        )}
        {r.phase === 'reveal' && r.verdict && (
          <>
            <span className="mx-slot" />
            <BigButton onClick={() => (onRoundOver ? onRoundOver(r.verdict!.loser, r.verdict!.sips) : setR(newRound(r.verdict!.loser)))}>
              {onRoundOver ? t('Count it and go on') : t('New round: {name} starts', { name: players[r.verdict.loser].name })}
            </BigButton>
          </>
        )}
      </div>

      <Sheet open={picking} onClose={() => setPicking(false)} title={t('What do you announce?')} closeLabel={t('Cancel')}>
        <div className="mx-sheet-info">
          {claim && (
            <span className="mx-info">
              <span className="mx-info-label">{t('To beat')}</span>
              <span className="mx-info-val">{claim.value === MAEXCHEN ? t('Mäxchen') : claim.value}</span>
            </span>
          )}
          <span className="mx-info under">
            <span className="mx-info-label">{t('Under your cup')}</span>
            <span className="mx-info-val">{realValue ?? '?'}</span>
          </span>
        </div>
        <div className="mx-values">
          {[
            { cap: t('Numbers'), vs: VALUES.slice(0, 14) },
            { cap: t('Doubles'), vs: VALUES.slice(14, 20) },
            { cap: null, vs: VALUES.slice(20) },
          ].map(({ cap, vs }, g) => (
            <Fragment key={g}>
              {cap && <span className="mx-values-cap">{cap}</span>}
              {vs.map((v) => {
                const ok = allowed.includes(v);
                return (
                  <button
                    key={v}
                    type="button"
                    className={`mx-value${choice === v ? ' on' : ''}${v === MAEXCHEN ? ' max' : isDouble(v) ? ' double' : ''}${v === realValue ? ' real' : ''}`}
                    disabled={!ok}
                    aria-pressed={choice === v}
                    aria-label={label(v)}
                    onClick={() => {
                      sfx.tick();
                      buzz(6);
                      setChoice(v);
                    }}
                  >
                    <span className="mx-value-num">{v}</span>
                    {v === MAEXCHEN ? <span className="mx-value-name">{t('Mäxchen')}</span> : isDouble(v) && <span className="mx-value-tag">{t('Double')}</span>}
                  </button>
                );
              })}
            </Fragment>
          ))}
        </div>
        {!known && <p className="fine-print">{t('Low to high: 31 … 65, then the doubles, then the Mäxchen (21).')}</p>}
        <BigButton size="xl" onClick={doAnnounce} disabled={choice == null}>
          {choice == null ? t('Pick a value') : t('Announce {value}', { value: label(choice) })}
        </BigButton>
      </Sheet>
    </div>
  );
}

/** "54", "Double 4s" or "Mäxchen". */
function label(v: Value) {
  if (v === MAEXCHEN) return t('Mäxchen');
  if (isDouble(v)) return t('Double {n}s', { n: v % 10 });
  return String(v);
}

function ValueText({ v }: { v: Value }) {
  return (
    <span className="mx-claim-value">
      {v === MAEXCHEN ? t('Mäxchen') : v}
      {isDouble(v) && <span className="mx-claim-tag">{t('Double')}</span>}
    </span>
  );
}

/** Where the pips sit on a die (in a 0–100 square) for each number. */
const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [26, 26],
    [50, 50],
    [74, 74],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [27, 27],
    [73, 27],
    [50, 50],
    [27, 73],
    [73, 73],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

function Die({ n }: { n: number }) {
  return (
    <svg className="mx-die" viewBox="0 0 100 100" role="img" aria-label={String(n)}>
      <rect x="4" y="8" width="92" height="88" rx="20" className="mx-die-side" />
      <rect x="4" y="2" width="92" height="88" rx="20" className="mx-die-face" />
      {PIPS[n].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y - 4} r="9" className={n === 1 ? 'mx-pip one' : 'mx-pip'} />
      ))}
    </svg>
  );
}

/** The round beer mat under the cup, lying on the table at an angle, with its edge showing. */
function Coaster() {
  return (
    <span className="mx-coaster" aria-hidden>
      <span className="mx-mat">
        {/* The cardboard's white edge: layers stacked below the print. */}
        {[6, 5, 4, 3, 2, 1].map((i) => (
          <span key={i} className="mx-mat-layer edge" style={{ '--i': i } as CSSProperties} />
        ))}
        {/* The print: drawn here (no picture to load, so the mat is there with the cup), and no
            brewery's: a Heuriger mat of our own. */}
        <svg className="mx-mat-layer" viewBox="0 0 100 100">
          <defs>
            <radialGradient id="mx-mat-paper" cx="0.35" cy="0.3" r="0.9">
              <stop offset="0" stopColor="#f8f2e1" />
              <stop offset="1" stopColor="#e8dec2" />
            </radialGradient>
            <radialGradient id="mx-grape" cx="0.35" cy="0.3" r="0.8">
              <stop offset="0" stopColor="#a8508f" />
              <stop offset="1" stopColor="#5a1f4d" />
            </radialGradient>
          </defs>
          <circle cx="50" cy="50" r="50" fill="url(#mx-mat-paper)" />
          {/* A Heuriger's round mat: a red band, a green one, and a bunch of grapes on a vine leaf, no words. */}
          <circle cx="50" cy="50" r="46.6" fill="none" stroke="#c0282d" strokeWidth="5.6" />
          <circle cx="50" cy="50" r="46.6" fill="none" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" strokeDasharray="0.1 4.6" opacity="0.9" />
          <circle cx="50" cy="50" r="41" fill="none" stroke="#2f6b3a" strokeWidth="1.2" />
          <circle cx="50" cy="50" r="38.6" fill="none" stroke="#c9a23a" strokeWidth="0.7" strokeDasharray="1.6 2.2" />
          <path
            d="M50 17c-4 0-6 4-6 7-4-3-9-1-8 4 1 3 4 3 5 4-4 1-7 5-4 9 3 3 8 0 10-1l3 6 3-6c2 1 7 4 10 1 3-4 0-8-4-9 1-1 4-1 5-4 1-5-4-7-8-4 0-3-2-7-6-7z"
            fill="#3f8a43"
            stroke="#2a5f2e"
            strokeWidth="0.6"
          />
          <path d="M50 24v22M50 33l-6-4M50 33l6-4M50 41l-7-3M50 41l7-3" fill="none" stroke="#2a5f2e" strokeWidth="0.7" strokeLinecap="round" />
          <g fill="url(#mx-grape)" stroke="#4a1740" strokeWidth="0.5">
            {[
              [39.5, 52.5], [45.5, 52.5], [51.5, 52.5], [57.5, 52.5],
              [42.5, 58.5], [48.5, 58.5], [54.5, 58.5],
              [45.5, 64.5], [51.5, 64.5],
              [48.5, 70.5],
            ].map(([x, y]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="3.2" />
            ))}
          </g>
          <g fill="#fff" opacity="0.55">
            {[[38.6, 51.4], [44.6, 51.4], [50.6, 51.4], [56.6, 51.4], [41.6, 57.4], [47.6, 57.4], [53.6, 57.4]].map(([x, y]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="0.8" />
            ))}
          </g>
        </svg>
      </span>
    </span>
  );
}

/** The leather dice cup (like the one in 5000), upside down on the mat: its closed bottom on top. */
function Cup() {
  return (
    <svg viewBox="0 0 100 110" aria-hidden>
      <path className="mx-cup-body" d="M23 10h54l10 86Q50 108 13 96z" />
      <path className="mx-cup-band" d="M14.6 82Q50 94 85.4 82L87 96Q50 108 13 96z" />
      <ellipse className="mx-cup-top" cx="50" cy="10" rx="27" ry="7" />
      <path className="mx-cup-stitch" d="M21 24Q50 33 79 24M16 78Q50 90 84 78" />
      <path className="mx-cup-shine" d="M30 18l-7 70" />
    </svg>
  );
}
