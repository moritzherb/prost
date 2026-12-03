import { useState, type CSSProperties } from 'react';
import { useCrewButton, useYourTurn } from '../../lib/turn';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import { EndMark } from '../../components/Finished';
import { CardFace } from '../../components/PlayingCard';
import Tap from '../../components/Tap';
import { t, tx } from '../../i18n';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { useShared } from '../../net/shared';
import { useApp } from '../../state/AppState';
import { isJoker, MAX_PLAYERS, MIN_PLAYERS, newGame, play, slap, slapRule, take, type Card, type Entry, type Game, type SlapRule } from './logic';
import { allowedErs, CLASSIC_ERS, cleanErs, isClassic } from './premium';
import RulesPanel, { cleanSetup, comboText, SLAP_NAME } from './RulesPanel';
import { OldPhones, Standings, useMay, useStored } from '../../premium/RulesBits';
import { unlocked } from '../../premium/catalog';
import { getEntitlements } from '../../premium/store';
import { addGame, cleanTour, newTour, tourOver, type Tour } from '../../premium/tournament';
import { outdated, ROOM_CAPS } from '../../net/protocol';
const CAP = ROOM_CAPS['rat-screw'];

interface Seat {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

interface Shared {
  g: Game | null;
  seats: Seat[];
  /** Premium: a tournament over several games (the wins before the game in play). */
  tour?: Tour;
}

/** The rules a guest's move must leave as they are (the host checks, net/shared.ts). */
const rulesInPlay = (s: Shared) => s.g?.rules ?? null;
/** Rules from another phone or storage, checked again (a damaged one can't break the game). */
const checked = (g: Game): Game => (g.rules ? { ...g, rules: cleanErs(g.rules) } : g);
const winsOf = (g: Game) => g.piles.map((_, i) => (i === g.winner ? 1 : 0));
/** A new game with these rules (the classic game keeps its shape: no rules in it). */
const gameWith = (players: number, jokers: boolean, rules: typeof CLASSIC_ERS) => newGame(players, jokers, undefined, isClassic(rules) ? undefined : rules);

/** English; render with t(). */
const RULE_NAME: Record<SlapRule, string> = {
  joker: tx('Joker'),
  double: tx('Double'),
  sandwich: tx('Sandwich'),
  tens: tx('Tens'),
  run: tx('Four in a row'),
  marriage: tx('Marriage'),
  custom: tx('House combination'),
};

/** How many of the middle's top cards show, fanned (the ones before peeking out under it). */
const FAN = 5;

/** Egyptian Rat Screw: everyone on their own phone, their pile in front of them, one Slap button. */
export default function RatScrew() {
  const { state, set, room, isHost, myId } = useShared<Shared>('ers', { g: null, seats: [] }, rulesInPlay, CAP);
  const [setup, setSetup] = useStored('rat-screw:setup', cleanSetup);
  const may = useMay();
  const known = useApp().knows('rat-screw');
  // Everyone in the room: a phone that's locked for a moment still plays.
  const people = room.members;
  // Setting up: new players join the room (its code is in the crew sheet).
  useCrewButton((!state.g || state.seats.length < MIN_PLAYERS) && isHost ? 'room' : null);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [jokers, setJokers] = useState(false);

  /* ---------- Lobby ---------- */
  if (!state.g || state.seats.length < MIN_PLAYERS) {
    if (!isHost) {
      const host = room.members.find((m) => m.host);
      return (
        <div className="bd">
          <div className="connecting">
            <h2 className="bd-title">{t('Egyptian Rat Screw')}</h2>
            <p className="lead">{host ? t('Waiting for {name} to deal…', { name: host.name }) : t('Waiting for the host to deal…')}</p>
          </div>
        </div>
      );
    }
    const chosen = (picked ?? people.slice(0, MAX_PLAYERS).map((m) => m.id)).filter((id) => people.some((m) => m.id === id));
    const toggle = (id: string) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id].slice(-MAX_PLAYERS));
    const seats: Seat[] = people.filter((m) => chosen.includes(m.id)).map((m) => ({ id: m.id, name: m.name, avatar: m.avatar, color: m.color }));
    return (
      <div className="bd">
        <div className="bd-head">
          <span className="kicker">{t('2 to 8 players, every card dealt')}</span>
          <h2 className="bd-title big">{t('Egyptian Rat Screw')}</h2>
          {!known && <p className="lead">{t('Play your top card in turn. Slap the pile when the cards allow it: the first slap takes it all.')}</p>}
        </div>
        <h3 className="section-title">{t('Who plays?')}</h3>
        <div className="pick-grid">
          {people.map((m) => (
            <Tap key={m.id} className={`pick-chip${chosen.includes(m.id) ? ' selected' : ''}${m.online ? '' : ' offline'}`} style={{ '--chip': m.color } as CSSProperties} onClick={() => toggle(m.id)}>
              <span className="pick-chip-avatar">
                <Avatar name={m.name} color={m.color} photo={m.photo} />
              </span>
              <span className="pick-chip-name">{m.name}</span>
            </Tap>
          ))}
        </div>
        <div className="settings-list">
          <button type="button" role="switch" aria-checked={jokers} className={`setting-row${jokers ? ' on' : ''}`} onClick={() => setJokers(!jokers)}>
            <span className="setting-text">
              <span className="setting-label">{t('With Jokers')}</span>
              <span className="setting-hint">{t('Two Jokers in the deck: a Joker on the pile may always be slapped.')}</span>
            </span>
            <span className="switch">
              <span className="switch-knob" />
            </span>
          </button>
        </div>
        <RulesPanel setup={setup} onChange={setSetup} />
        <OldPhones members={room.members} cap={CAP} custom={!isClassic(allowedErs(setup.rules, may))} />
        <div className="sticky-action">
          <BigButton
            size="xl"
            disabled={seats.length < MIN_PLAYERS}
            onClick={() => {
              // Premium is checked as the game starts: without it, or with an older app in the room, the classic game.
              const rules = outdated(room.members, CAP).length ? CLASSIC_ERS : allowedErs(setup.rules, may);
              const games = may('rat-screw.tournament') ? setup.tour : 0;
              set({ g: gameWith(seats.length, jokers, rules), seats, ...(games ? { tour: newTour(games, seats.length) } : {}) });
            }}
          >
            {seats.length < MIN_PLAYERS ? t('At least 2 players') : t('Deal the cards')}
          </BigButton>
        </div>
      </div>
    );
  }

  const me = state.seats.findIndex((s) => s.id === myId);
  const photoOf = (id: string) => room.members.find((m) => m.id === id)?.photo;
  return (
    <Table
      g={checked(state.g)}
      seats={state.seats}
      me={me}
      photoOf={photoOf}
      act={(next) => set((s) => (s.g ? { ...s, g: next(checked(s.g)) } : s))}
      onNewGame={() => set((s) => ({ ...s, g: null, tour: undefined }))}
      tour={state.tour ? (cleanTour(state.tour, state.seats.length) ?? undefined) : undefined}
      // A tournament goes on with the next game: Premium, the rules and the room checked again.
      onNextGame={() =>
        set((s) => {
          const owned = getEntitlements();
          const before = s.g && s.tour ? cleanTour(s.tour, s.seats.length) : null;
          if (!s.g || !before || !unlocked('rat-screw.tournament', owned)) return { ...s, g: null, tour: undefined };
          const next = addGame(before, winsOf(s.g));
          if (tourOver(next)) return { ...s, g: null, tour: undefined };
          const rules = outdated(room.members, CAP).length ? CLASSIC_ERS : allowedErs(s.g.rules ?? CLASSIC_ERS, (id) => unlocked(id, owned));
          return { ...s, g: gameWith(s.seats.length, s.g.jokers, rules), tour: next };
        })
      }
      isHost={isHost}
    />
  );
}

function Table({
  g,
  seats,
  me,
  photoOf,
  act,
  onNewGame,
  isHost,
  tour: before,
  onNextGame,
}: {
  g: Game;
  seats: Seat[];
  tour?: Tour;
  onNextGame: () => void;
  me: number;
  photoOf: (id: string) => string | undefined;
  act: (next: (g: Game) => Game) => void;
  onNewGame: () => void;
  isHost: boolean;
}) {
  const name = (i: number) => seats[i]?.name ?? t('Someone');
  const mine = me >= 0 ? g.piles[me] : [];
  const myTurn = me >= 0 && g.turn === me && g.claim == null && g.winner == null && mine.length > 0 && !(g.lives && g.out[me]);
  useYourTurn(myTurn);
  const myClaim = me >= 0 && g.claim === me;
  const out = me >= 0 && g.out[me];
  const others = seats.map((s, i) => ({ s, i })).filter(({ i }) => i !== me);
  const fan = g.middle.slice(-FAN);
  // A wrong slap just now: a card goes off the slapper's pile and under each of the others'.
  const wrong = wrongSlap(g);
  const fxFor = (i: number): StackFx | undefined => {
    if (!wrong) return undefined;
    const key = flashKey(g);
    if (i === wrong.from) return { key, give: wrong.to.length };
    const at = wrong.to.indexOf(i);
    return at >= 0 ? { key, get: at } : undefined;
  };

  // The tournament with this game counted (stored once the next game is dealt).
  const after = before && g.winner != null ? addGame(before, winsOf(g)) : null;
  if (g.winner != null) {
    return (
      <div className="bd rs-over">
        <EndMark />
        <div className="bd-head center">
          <h2 className="bd-title big">{g.winner === me ? t('You have every card') : t('{name} has every card', { name: name(g.winner) })}</h2>
        </div>
        {after && <Standings names={seats.map((s) => s.name)} score={after.score} best="high" played={after.played} games={after.games} unit={(n) => (n === 1 ? t('1 win') : t('{n} wins', { n }))} />}
        {isHost && (
          <div className="sticky-action">
            {after && !tourOver(after) ? (
              <BigButton size="xl" onClick={onNextGame}>
                {t('Next game')}
              </BigButton>
            ) : (
              <BigButton size="xl" onClick={onNewGame}>
                {t('New game')}
              </BigButton>
            )}
          </div>
        )}
      </div>
    );
  }

  const status =
    g.claim != null
      ? myClaim
        ? t('The pile is yours: take it')
        : t('{name} wins the pile', { name: name(g.claim) })
      : g.challenger != null
        ? g.turn === me
          ? t('A face card: answer it, {n} tries', { n: g.tries })
          : t('{name} has {n} tries', { name: name(g.turn), n: g.tries })
        : myTurn
          ? t('Your turn')
          : t('{name}’s turn', { name: name(g.turn) });

  return (
    <div className="rs fill">
      {/* Everyone else: their pile in front of them, as many cards as they hold. */}
      <div className="rs-others">
        {others.map(({ s, i }) => (
          <div key={s.id} className={`rs-seat${g.turn === i && g.claim == null ? ' on' : ''}${g.out[i] ? ' out' : ''}`}>
            <span className="rs-seat-who">
              <span className="bd-avatar xs" style={{ background: s.color }}>
                <Avatar name={s.name} color={s.color} photo={photoOf(s.id)} />
              </span>
              <span className="rs-seat-name">{s.name}</span>
            </span>
            <Stack n={g.piles[i].length} fx={fxFor(i)} label={t('{name}: {n} cards', { name: s.name, n: g.piles[i].length })} />
          </div>
        ))}
      </div>

      <p className="rs-status" aria-live="polite">
        {status}
      </p>
      {g.rules && (
        <p className="pl-rules center">
          {[
            ...(g.rules.mode !== 'classic' ? [g.rules.mode === 'chaos' ? t('Chaos') : t('Survival')] : []),
            ...(['joker', 'double', 'sandwich', 'tens', 'run', 'marriage'] as const).filter((k) => !g.rules!.slaps[k]).map((k) => t('No {rule}', { rule: t(SLAP_NAME[k]) })),
            ...g.rules.custom.map(comboText),
          ].join(' · ')}
          {g.lives && me >= 0 && ` · ${t('Your lives: {n}', { n: g.lives[me] })}`}
        </p>
      )}

      {/* The middle: the top card, the ones before it peeking out under it. */}
      <div className="rs-middle" style={{ '--half': (fan.length - 1) / 2 } as CSSProperties} aria-label={t('{n} cards in the middle', { n: g.middle.length })}>
        {fan.map((c, k) => (
          <div
            key={`${g.middle.length - fan.length + k}`}
            // The bottom one shows the edges of the cards under it (more in the pile than fanned out).
            className={`rs-fan-card${k === 0 && g.middle.length > FAN ? ' under' : ''}`}
            style={{ '--k': k - (fan.length - 1), '--tilt': `${((g.middle.length - fan.length + k) * 37) % 13 - 6}deg`, '--under': Math.min(3, g.middle.length - FAN) } as CSSProperties}
          >
            <Face card={c} />
          </div>
        ))}
        {/* What just happened (a slap, a wrong one, a pile taken): big in the middle for a moment. */}
        {/* A slap: a hand comes down on the pile. */}
        {(g.last?.k === 'slap' || g.last?.k === 'wrong' || g.last?.k === 'out') && (
          <span key={`hit-${flashKey(g)}`} className={`rs-hit ${g.last.k}`} aria-hidden>
            <HandIcon />
          </span>
        )}
        {/* What just happened, big over the pile for a moment, with why underneath. */}
        {g.last && (
          <span key={flashKey(g)} className={`rs-flash ${g.last.k}`} role="status">
            <strong>{flashText(g.last, name)}</strong>
            <small>{flashWhy(g.last)}</small>
          </span>
        )}
        {/* The pile is yours: the button to take it, at the pile's foot. */}
        {myClaim && (
          <BigButton
            className="rs-take"
            onClick={() => {
              sfx.pop();
              buzz([20, 40, 20]);
              act((x) => take(x, me));
            }}
          >
            {t('Take the pile')}
          </BigButton>
        )}
      </div>

      {/* You: your pile bottom left (tap it to play), the Slap button bottom right. */}
      <div className="rs-me">
        <button
          type="button"
          className={`rs-mine${myTurn ? ' go' : ''}`}
          disabled={!myTurn}
          aria-label={myTurn ? t('Play your top card') : t('Your pile: {n} cards', { n: mine.length })}
          onClick={() => {
            sfx.tick();
            buzz(10);
            act((x) => play(x, me));
          }}
        >
          <Stack n={mine.length} big fx={me >= 0 ? fxFor(me) : undefined} label="" />
          <span className="rs-mine-label">{myTurn ? t('Tap to play') : me >= 0 ? t('{n} cards', { n: mine.length }) : t('Watching')}</span>
        </button>
        {me >= 0 && (
          <button
            type="button"
            className="rs-slap"
            disabled={out}
            onClick={() => {
              const right = !!slapRule(g.middle, g.rules);
              buzz(right ? [30, 30, 60] : 40);
              if (right) celebrate();
              else sfx.boo();
              act((x) => slap(x, me));
            }}
          >
            {!out && <HandIcon />}
            <span>{out ? t('Out') : t('Slap')}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** Changes with every new event, so the flash plays again for each one. */
const flashKey = (g: Game) => `${g.last?.k}:${g.last?.by}:${g.middle.length}:${g.piles.map((p) => p.length).join(',')}:${g.lives?.join(',') ?? ''}`;

/** The flash: who slapped (or that it was wrong), or who took the pile. */
function flashText(e: Entry, name: (i: number) => string) {
  if (e.k === 'slap') return t('{name} slapped', { name: name(e.by) });
  if (e.k === 'wrong') return t('Wrong slap');
  if (e.k === 'out') return t('{name} is out', { name: name(e.by) });
  return t('{name} takes it', { name: name(e.by) });
}

/** Under the flash: why. */
function flashWhy(e: Entry) {
  if (e.k === 'slap') return `${t(RULE_NAME[e.rule])} · ${t('{n} cards', { n: e.n })}`;
  if (e.k === 'wrong') return e.gave === 1 ? t('Nothing to slap: a card to the other player') : t('Nothing to slap: a card to each of the others');
  if (e.k === 'out') return t('Slapped wrong without cards');
  return t('{n} cards', { n: e.n });
}

/** An open hand, for the Slap pad. */
function HandIcon() {
  return (
    <svg className="rs-slap-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8" />
      <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15" />
    </svg>
  );
}

/** Who gave a card for the wrong slap just now, and who got one (in the order the rules hand them out). */
function wrongSlap(g: Game): { from: number; to: number[] } | null {
  const e = g.last;
  if (e?.k !== 'wrong') return null;
  const n = g.piles.length;
  const to: number[] = [];
  for (let k = 1; k < n && to.length < e.gave; k++) {
    const seat = (e.by + k) % n;
    if (!g.out[seat]) to.push(seat);
  }
  return { from: e.by, to };
}

/** A wrong slap on this pile: cards going off it (give), or one going under it (get: its turn in the round). */
interface StackFx {
  key: string;
  give?: number;
  get?: number;
}

/** A face-down pile, as thick as the cards in it (a hair per card), never a number. */
function Stack({ n, big, fx, label }: { n: number; big?: boolean; fx?: StackFx; label: string }) {
  const layers = Math.min(n, 60);
  const give = fx?.give ?? 0;
  return (
    <span
      key={fx?.get != null ? `got-${fx.key}` : undefined}
      className={`rs-stack${big ? ' big' : ''}${n ? '' : ' empty'}${fx?.get != null ? ' got' : ''}`}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      style={{ '--n': layers, '--d': fx?.get ?? 0 } as CSSProperties}
    >
      {/* The card given to this pile: drawn first, so it slides in under the others. */}
      {fx?.get != null && <i key={`get-${fx.key}`} className="rs-get" style={{ '--k': 0 } as CSSProperties} />}
      {Array.from({ length: layers }, (_, k) => (
        <i key={k} className={k === layers - 1 ? 'top' : undefined} style={{ '--k': k } as CSSProperties} />
      ))}
      {/* The cards given away: on top of the pile for a moment, then off it one after another. */}
      {Array.from({ length: give }, (_, j) => (
        <i
          key={`give-${fx?.key}-${j}`}
          className="rs-give"
          style={{ '--k': layers + give - 1 - j, '--d': j, '--side': 1 } as CSSProperties}
        />
      ))}
    </span>
  );
}

/** A card's face; a Joker drawn on its own (the deck has none). */
function Face({ card }: { card: Card }) {
  if (isJoker(card))
    return (
      <div className="pcard-face pcard-front rs-joker">
        <span>{t('Joker')}</span>
      </div>
    );
  return <CardFace card={card as Parameters<typeof CardFace>[0]['card']} />;
}
