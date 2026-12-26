import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useHeld } from '../../lib/hold';
import { createPortal } from 'react-dom';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Bump from '../../components/Bump';
import Finished from '../../components/Finished';
import Tap from '../../components/Tap';
import Waiting from '../../components/Waiting';
import { getLang, t, tx } from '../../i18n';
import { buzz as vibrate, celebrate, sfx } from '../../lib/fx';
import { winTitle } from '../../lib/winTitle';
import { useTapGuard } from '../../lib/tapGuard';
import { useCrewButton } from '../../lib/turn';
import { useShared } from '../../net/shared';
import { canSeal } from '../../net/table';
import { useApp } from '../../state/AppState';
import { buzz, canBuzz, judge, questionAt, quizForBuzzer, quizRulesInPlay, ranking, sideOf, skip, validGuestBuzz, winnersOf, type Kind, type Quiz, type Side } from './logic';
import { type Level, type Question, type Topic } from './questions';
import { cleanQuiz } from './premium';
import { typedQ, useQuizSetup } from './QuizSetup';
import { OldApps, OldPhones } from '../../premium/RulesBits';
import { outdated, ROOM_CAPS } from '../../net/protocol';

const CAP = ROOM_CAPS['pub-quiz'];
/** Rules from another phone or storage, checked again. */
const checked = (q: Quiz): Quiz => (q.rules ? { ...q, rules: cleanQuiz(q.rules) } : q);
/** The topic line of a question: one of your own says its category, the others their topic. */
export const topicOf = (item: Question) => (item.own ? (item.cat ? typedQ(item.cat) : t('Your own questions')) : t(TOPIC_NAME[item.topic]));
/** A question's text (or answer): one of your own as typed (store-safe), the others in the app's language. */
export const textOf = (item: Question, lang: 'de' | 'en', which: 'q' | 'a' = 'q') => (item.own ? typedQ(item[which][lang]) : item[which][lang]);

/** The mode in play, one line; Speed: the question's clock (time up: the next question). */
export function ModeLine({ q, onTimeUp }: { q: Quiz; onTimeUp?: () => void }) {
  const r = q.rules;
  const speed = r?.mode === 'speed';
  const [left, setLeft] = useState(r?.seconds ?? 0);
  // The time left by the clock on the wall: the page's timers stop while the phone is away.
  const ms = useRef(0);
  // Shot-o-Clock over the game: the clock stops, and goes on from where it was (lib/hold.ts).
  const held = useHeld();
  useEffect(() => {
    if (!speed || q.phase !== 'ask') return;
    ms.current = r!.seconds * 1000;
    setLeft(r!.seconds);
    // A new question starts the clock again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.at, q.phase, speed]);
  useEffect(() => {
    if (!speed || q.phase !== 'ask' || held) return;
    const end = Date.now() + ms.current;
    const id = window.setInterval(() => {
      ms.current = end - Date.now();
      setLeft(Math.ceil(ms.current / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [q.at, q.phase, speed, held]);
  useEffect(() => {
    if (speed && left <= 0 && q.phase === 'ask') onTimeUp?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);
  if (!r || r.mode === 'classic') return null;
  const name = { sudden: t('Sudden Death'), speed: t('Speed'), wager: t('Wager'), survival: t('Survival') }[r.mode];
  return <p className="pl-rules center">{speed && q.phase === 'ask' ? `${name}: ${t('{n} s left', { n: Math.max(0, left) })}` : name}</p>;
}

interface Shared {
  quiz: Quiz | null;
}

export const LEVELS: { id: Level; label: string }[] = [
  { id: 1, label: tx('Easy') },
  { id: 2, label: tx('Medium') },
  { id: 3, label: tx('Hard') },
  { id: 4, label: tx('Impossible') },
];
/** The teams' colours to pick from, each with the name a team of that colour has until it's renamed. */
const TEAM_COLORS = ['#ff5a5f', '#3da9fc', '#ffc93c', '#7ae582', '#b388ff', '#ff8a3d', '#2ec4b6', '#f15bb5'];
const TEAM_NAMES = [tx('Team Red'), tx('Team Blue'), tx('Team Yellow'), tx('Team Green'), tx('Team Purple'), tx('Team Orange'), tx('Team Teal'), tx('Team Pink')];

export const TOPIC_NAME: Record<Topic, string> = {
  general: tx('General knowledge'),
  film: tx('Film & TV'),
  sports: tx('Sports'),
  entertainment: tx('Music & stars'),
  history: tx('History'),
  geography: tx('Geography'),
  science: tx('Science'),
  food: tx('Food & drink'),
  gaming: tx('Gaming'),
  art: tx('Art & fashion'),
  myth: tx('Mythology'),
  trash: tx('Reality TV'),
  truefalse: tx('True or false'),
  estimate: tx('Estimate'),
  first: tx('What came first?'),
  lie: tx('Two truths and a lie'),
  odd: tx('Odd one out'),
  words: tx('Wordplay & logic'),
  plot: tx('Badly explained'),
  connect: tx('Connections'),
  decades: tx('Decades'),
  couples: tx('Couples'),
  party: tx('Party & Pop Culture'),
};

/** The lead-ins that only repeat the type shown on the card's top line (so they're left off the question). */
const REPEATS = new Set(['True or false', 'Wahr oder falsch', 'Estimate', 'Schätzfrage', 'Schätzt', 'Odd one out', 'Was passt nicht', 'Badly explained', 'Schlecht erklärt', 'What came first', 'Was kam zuerst']);
/** A lead-in that is itself a question ("What comes next") gets its question mark. */
const asked = (lead: string) => (/\b(what|which|how|where|who|when|odd one out|was|welche[rsmn]?|wie|wo|wer|wann)\b/i.test(lead) && !/[?]$/.test(lead) ? `${lead}?` : lead);
const cap = (x: string) => x.charAt(0).toLocaleUpperCase() + x.slice(1);

/**
 * A question as the card shows it. The text is one string; its parts are told apart here. Every
 * line starts with a capital. A lead-in before a colon ("What comes next: …") becomes a small line
 * over the question, unless it only repeats the type on the top line. Two truths and a lie shows
 * only its subject in big letters (the type is on the top line), the options "A) … B) … C) …" each
 * on a row of their own.
 */
export function QuestionText({ text, topic }: { text: string; topic: Topic }) {
  const opts = text.match(/^(.*?)\s*A\)\s*(.*?)\s*B\)\s*(.*?)\s*C\)\s*(.*)$/s);
  const whole = opts ? opts[1].replace(/:\s*$/, '') : text;
  const lead = !opts ? whole.match(/^([^:„“”"]{3,40}):\s+(.+)$/s) : null;
  const subject = topic === 'lie' ? whole.split(/\s+[–-]\s+/).slice(1).join(' – ') : '';
  const body = subject || (lead ? lead[2] : whole);
  const line = lead && !REPEATS.has(lead[1]) ? asked(lead[1]) : null;
  return (
    <>
      {line && <span className="pq-lead">{cap(line)}</span>}
      <p className="pq-question">{cap(body)}</p>
      {opts && (
        <ol className="pq-options">
          {opts.slice(2).map((o, i) => (
            <li key={i}>
              <b>{'ABC'[i]}</b>
              <span>{cap(o)}</span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

/** How hard a question is: four small dots, as many filled as its level, named for screen readers. */
export function LevelDots({ level }: { level: Level }) {
  return (
    <span className="pq-level" role="img" aria-label={t(LEVELS[level - 1].label)}>
      {LEVELS.map((l) => (
        <i key={l.id} className={l.id <= level ? 'on' : undefined} />
      ))}
    </span>
  );
}


/** The names the setup shows (shared with the solo quiz). */
export const SETUP_NAMES = {
  topic: (c: Topic) => t(TOPIC_NAME[c]),
  kind: (k: Kind) => t(k === 'classic' ? tx('Classic questions') : TOPIC_NAME[k]),
  level: (l: Level) => t(LEVELS[l - 1].label),
};

/** What a buzzer phone is sent: no question and no answer. */
const forBuzzer = (s: Shared): Shared => (s.quiz ? { quiz: quizForBuzzer(s.quiz) } : s);

const guestMove = (cur: Shared, next: Shared, from: string) => !!cur.quiz && !!next.quiz && validGuestBuzz(cur.quiz, next.quiz, from);

/** Pub Quiz: this phone (the host's) asks; every other phone is a buzzer. */
export default function PubQuiz() {
  const { state, set, room, isHost, myId } = useShared<Shared>('pq', { quiz: null }, quizRulesInPlay, CAP, guestMove, undefined, forBuzzer);
  useCrewButton(!state.quiz && isHost ? 'room' : null);
  const host = room.members.find((m) => m.host)?.name;
  if (!state.quiz)
    return isHost ? <Setup room={room} onStart={(quiz) => set({ quiz })} /> : (
      <div className="bd">
        <Waiting game="pub-quiz" text={host ? t('Waiting for {name} to start the quiz…', { name: host }) : t('Waiting for the host to start…')} />
      </div>
    );
  const act = (next: (q: Quiz) => Quiz) => set((s) => (s.quiz ? { quiz: next(checked(s.quiz)) } : s));
  const quiz = checked(state.quiz);
  return isHost ? <Master q={quiz} act={act} onNew={() => set({ quiz: null })} /> : <Buzzer q={quiz} myId={myId} act={act} />;
}

function Setup({ room, onStart }: { room: ReturnType<typeof useShared<Shared>>['room']; onStart: (q: Quiz) => void }) {
  const known = useApp().knows('pub-quiz');
  // Only phones with sealed messages: an old app's gets nothing of this game, so it doesn't play.
  const players = room.members.filter((m) => !m.host && canSeal(m));
  const quiz = useQuizSetup(SETUP_NAMES);
  const [teams, setTeams] = useState(false);
  // In teams: which team each player is in (by turns, changed with a tap).
  const [teamOf, setTeamOf] = useState<Record<string, number>>({});
  const nTeams = Math.max(2, Math.min(4, Math.ceil(players.length / 2)));
  const team = (id: string, i: number) => (teamOf[id] ?? i % nTeams) % nTeams;
  // Each team's colour (a place in TEAM_COLORS) and its own name, if it was given one.
  const [hues, setHues] = useState([0, 1, 2, 3]);
  const [names, setNames] = useState<string[]>([]);
  const colorOf = (k: number) => TEAM_COLORS[hues[k]];
  const nameOf = (k: number) => names[k]?.trim() || t(TEAM_NAMES[hues[k]]);
  // The next colour no other team has.
  const recolor = (k: number) =>
    setHues((h) => {
      const taken = h.filter((_, j) => j !== k && j < nTeams);
      let next = h[k];
      do next = (next + 1) % TEAM_COLORS.length;
      while (taken.includes(next));
      return h.map((x, j) => (j === k ? next : x));
    });
  const sides: Side[] = teams
    ? Array.from({ length: nTeams }, (_, k) => ({ id: `team-${k}`, name: nameOf(k), color: colorOf(k), members: players.filter((p, i) => team(p.id, i) === k).map((p) => p.id) })).filter(
        (s) => s.members.length,
      )
    : players.map((p) => ({ id: p.id, name: p.name, color: p.color, members: [p.id] }));
  const pool = quiz.available;
  return (
    <div className="bd">
      <div className="bd-head">
        <span className="kicker">{t('This phone asks, the others buzz')}</span>
        <h2 className="bd-title big">{t('Pub Quiz')}</h2>
        {!known && <p className="lead">{t('Read the question out. Whoever buzzes first answers; you say if it’s right.')}</p>}
      </div>
      {quiz.pickView}
      <h3 className="section-title">{t('How hard?')}</h3>
      {quiz.levelsView}
      <div className="seg two">
        <button type="button" className={`seg-btn${!teams ? ' active' : ''}`} aria-pressed={!teams} onClick={() => setTeams(false)}>
          <span className="seg-main">{t('Everyone alone')}</span>
        </button>
        <button type="button" className={`seg-btn${teams ? ' active' : ''}`} aria-pressed={teams} onClick={() => setTeams(true)} disabled={players.length < 2}>
          <span className="seg-main">{t('In teams')}</span>
        </button>
      </div>
      <div className="pick-grid">
        {players.map((p, i) => (
          <Tap
            key={p.id}
            className="pick-chip selected"
            style={{ '--chip': teams ? colorOf(team(p.id, i)) : p.color } as CSSProperties}
            onClick={() => teams && setTeamOf((x) => ({ ...x, [p.id]: team(p.id, i) + 1 }))}
          >
            <span className="pick-chip-avatar">
              <Avatar name={p.name} color={p.color} photo={p.photo} />
            </span>
            <span className="pick-chip-name">{p.name}</span>
          </Tap>
        ))}
      </div>
      {teams && <p className="fine-print">{t('Tap a player to move them to the next team. Each team buzzes on any of its phones.')}</p>}
      {/* The teams: tap the dot for another colour, type a name of your own. */}
      {teams && (
        <div className="pq-teams">
          {Array.from({ length: nTeams }, (_, k) => (
            <div key={k} className="pq-team" style={{ '--chip': colorOf(k) } as CSSProperties}>
              <button type="button" className="pq-team-color" aria-label={t('Change colour')} onClick={() => recolor(k)} />
              <input
                enterKeyHint="done"
                className="pq-team-name"
                value={names[k] ?? ''}
                placeholder={t(TEAM_NAMES[hues[k]])}
                maxLength={20}
                aria-label={t('Team name')}
                onChange={(e) => {
                  const v = e.target.value;
                  setNames((n) => Object.assign([...n], { [k]: v }));
                }}
              />
            </div>
          ))}
        </div>
      )}
      {quiz.premiumView}
      <OldPhones members={room.members} cap={CAP} custom={quiz.custom} />
      <OldApps members={room.members} />
      <div className="sticky-action">
        <BigButton
          size="xl"
          disabled={sides.length < 1 || !pool}
          // Premium checked as the quiz starts; with an older app in the room, the classic quiz from the free questions.
          onClick={() => onStart(outdated(room.members, CAP).length ? quiz.classic(sides) : quiz.start(sides))}
        >
          {players.length ? t('Start the quiz') : t('Waiting for players…')}
        </BigButton>
      </div>
    </div>
  );
}

/** The scores, best first: a slim row on top of every phone. */
export function Board({ q, mine, turn }: { q: Quiz; /** This phone's own. */ mine?: string | null; /** Whose turn it is. */ turn?: string }) {
  return (
    <div className="pq-board">
      {ranking(q).map((s) => (
        <span key={s.id} className={`pq-score${q.by === s.id ? ' buzzed' : ''}${mine === s.id ? ' mine' : ''}${turn === s.id ? ' turn' : ''}`} style={{ '--chip': s.color } as CSSProperties}>
          <span className="pq-score-name">{s.name}</span>
          <Bump className="pq-score-n" value={q.scores[s.id]} />
        </span>
      ))}
    </div>
  );
}

/**
 * An answer judged, on every phone: a big tick or cross in the colour of who answered, with their
 * name, then it's gone. Not for one already judged when this screen opened.
 */
export function VerdictFlash({ q }: { q: Quiz }) {
  const v = q.verdict;
  const [first] = useState(() => v?.n);
  useEffect(() => {
    if (!v || v.n === first) return;
    if (v.right) {
      sfx.tada();
      vibrate([40, 40, 80]);
    } else {
      sfx.boo();
      vibrate([80, 40, 80]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per verdict
  }, [v?.n]);
  const side = v && q.sides.find((s) => s.id === v.side);
  if (!v || !side || v.n === first) return null;
  // On the body: a transformed page around it would make `fixed` mean that page's box, not the screen.
  return createPortal(
    <div key={v.n} className={`pq-verdict ${v.right ? 'right' : 'wrong'}`} style={{ '--chip': side.color } as CSSProperties} role="status">
      <span className="pq-verdict-mark">
        {/* Drawn in, stroke by stroke (pathLength 1 for the dash animation). */}
        <svg viewBox="0 0 52 52" aria-hidden="true">
          {v.right ? (
            <path d="M15 27.5l7.5 7.5L38 18.5" pathLength={1} />
          ) : (
            <>
              <path d="M18 18l16 16" pathLength={1} />
              <path d="M34 18L18 34" pathLength={1} />
            </>
          )}
        </svg>
      </span>
      <div className="pq-verdict-text">
        <span className="pq-verdict-word">{v.right ? t('Right') : t('Wrong')}</span>
        <span className="pq-verdict-name">{side.name}</span>
      </div>
    </div>,
    document.body,
  );
}

/** Someone buzzed: their name pops up big on every phone. */
function useBuzzSound(q: Quiz) {
  const last = useRef(q.seq);
  useEffect(() => {
    if (q.seq === last.current) return;
    last.current = q.seq;
    if (q.phase === 'buzzed') {
      sfx.pop();
      vibrate([40, 30, 40]);
    }
  }, [q.seq, q.phase]);
}

function Master({ q, act, onNew }: { q: Quiz; act: (next: (q: Quiz) => Quiz) => void; onNew: () => void }) {
  useBuzzSound(q);
  // The next question's button comes up where Right and Wrong were: a double tap doesn't pass it by.
  const guard = useTapGuard();
  const say = (right: boolean) => {
    guard.mark();
    act((x) => judge(x, right));
  };
  const lang = getLang();
  useEffect(() => {
    if (q.phase === 'over') celebrate();
  }, [q.phase]);
  if (q.phase === 'over') return <End q={q} onNew={onNew} />;
  const item = questionAt(q, q.at);
  const by = q.sides.find((s) => s.id === q.by);
  return (
    <div className="pq fill">
      <VerdictFlash q={q} />
      <Board q={q} />
      <ModeLine q={q} onTimeUp={() => act(skip)} />
      <div className="pq-card" key={q.at}>
        <div className="pq-meta">
          <span>
            {t('Question {n} of {m}', { n: q.at + 1, m: q.deck.length })}: {topicOf(item)}
          </span>
          <LevelDots level={item.level} />
        </div>
        <QuestionText text={textOf(item, lang)} topic={item.topic} />
        <p className="pq-answer">
          <span>{t('Answer')}</span> {textOf(item, lang, 'a')}
        </p>
      </div>
      <div className="pq-master-foot">
        {by ? (
          <>
            <p key={q.seq} className="pq-buzzed" style={{ '--chip': by.color } as CSSProperties}>
              {q.stake != null ? t('{name} buzzed, stake {n}', { name: by.name, n: q.stake }) : t('{name} buzzed', { name: by.name })}
            </p>
            <div className="pq-judge">
              <BigButton variant="danger" onClick={() => say(false)}>
                {t('Wrong')}
              </BigButton>
              <BigButton onClick={() => say(true)}>{t('Right')}</BigButton>
            </div>
          </>
        ) : (
          <>
            <p className="pq-waiting">{t('Read it out. Waiting for a buzz…')}</p>
            <BigButton variant="glass" onClick={() => guard.ready() && act(skip)}>
              {t('Nobody knows: next question')}
            </BigButton>
          </>
        )}
      </div>
    </div>
  );
}

function Buzzer({ q, myId, act }: { q: Quiz; myId: string; act: (next: (q: Quiz) => Quiz) => void }) {
  useBuzzSound(q);
  const side = sideOf(q, myId);
  if (q.phase === 'over') return <End q={q} />;
  const can = !!side && canBuzz(q, side.id);
  const by = q.sides.find((s) => s.id === q.by);
  const mine = !!by && by.id === side?.id;
  const out = !!side && !!q.out?.includes(side.id);
  // Wager: the buzz is the stake.
  const wager = q.rules?.mode === 'wager';
  return (
    <div className={`pq fill${mine ? ' answering' : ''}`} style={mine ? ({ '--chip': by.color } as CSSProperties) : undefined}>
      <VerdictFlash q={q} />
      <Board q={q} mine={side?.id} />
      <p key={mine ? q.seq : 'status'} className={`pq-buzz-status${mine ? ' mine' : ''}`}>
        {out
          ? t('You’re out of this quiz.')
          : by
            ? mine
              ? t('You buzzed: answer now')
              : t('{name} buzzed', { name: by.name })
            : can
              ? wager
                ? t('Buzz with your stake: 1, 2 or 3 points')
                : t('Buzz when you know it')
              : side
                ? t('Wait until everyone else has buzzed')
                : t('You’re watching this quiz.')}
      </p>
      {side && q.lives && <p className="pl-rules center">{t('Lives: {n}', { n: q.lives[side.id] ?? 0 })}</p>}
      {wager && can && (
        <div className="preset-actions">
          {[1, 2, 3].map((n) => (
            <BigButton
              key={n}
              variant="light"
              onClick={() => {
                vibrate([60, 40, 60]);
                act((x) => buzz(x, side!.id, n));
              }}
            >
              {t('Buzz: {n}', { n })}
            </BigButton>
          ))}
        </div>
      )}
      <div className="pq-buzz-room">
        <button
          type="button"
          className={`pq-buzzer${can ? '' : ' off'}${by ? ' locked' : ''}${mine ? ' mine' : ''}`}
          style={(by ? { '--chip': by.color } : side ? { '--chip': side.color } : {}) as CSSProperties}
          disabled={!can || wager}
          onPointerDown={() => {
            if (!side || !can || wager) return;
            vibrate([60, 40, 60]);
            act((x) => buzz(x, side.id));
          }}
          aria-label={t('Buzz')}
        >
          {/* A real buzzer: nothing written on it. */}
          <span className="pq-buzzer-cap" />
        </button>
      </div>
    </div>
  );
}

export function End({ q, onNew }: { q: Quiz; onNew?: () => void }) {
  const order = ranking(q);
  const winners = winnersOf(q);
  return (
    <div className="bd">
      <Finished game="pub-quiz" end winner={winners.length === 1 && winners[0].members.length === 1 ? winners[0].members[0] : null} />
      <div className="bd-head center">
        <span className="kicker">{t('Quiz over')}</span>
        <h2 className="bd-title big">{winTitle(winners.map((s) => s.name))}</h2>
      </div>
      <ol className="vr-results">
        {order.map((s) => (
          <li key={s.id} className={winners.includes(s) ? 'won' : ''}>
            <span className="pq-dot" style={{ background: s.color }} />
            <span className="vr-results-name">{s.name}</span>
            <span className="vr-results-n">{q.scores[s.id]}</span>
          </li>
        ))}
      </ol>
      <EndActions again={onNew} againLabel={t('New quiz')} />
    </div>
  );
}
