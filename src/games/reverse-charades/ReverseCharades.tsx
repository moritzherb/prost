import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Alert from '../../components/Alert';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import Tap from '../../components/Tap';
import { t } from '../../i18n';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { useHeld } from '../../lib/hold';
import { useTapGuard } from '../../lib/tapGuard';
import { useCrewButton, usePlaying, useResetButton } from '../../lib/turn';
import { useApp, type Player } from '../../state/AppState';
import type { GameProps } from '../types';
import { addWords, cleanWords, currentWord, endTurn, got, guesserOf, leader, MAX_WORD, newGame, splitTeams, TARGET, teamsReady, TURN_S, type Game, type Team } from './logic';
import './ReverseCharades.css';

const TEAM_COLOR = ['var(--c-orange)', 'var(--c-blue)'];
const teamName = (k: Team) => (k === 0 ? t('Team A') : t('Team B'));

type Stage = { kind: 'teams' } | { kind: 'words'; who: number; words: string[]; more: boolean } | { kind: 'ready' } | { kind: 'turn'; scored: number } | { kind: 'times-up'; scored: number } | { kind: 'empty'; scored: number; mid: boolean };

export default function ReverseCharades({ players, exit }: GameProps) {
  const known = useApp().knows('reverse-charades');
  // Team B by player, not by place: the crew can change while the teams are on screen (who joins starts in team A).
  const [teamB, setTeamB] = useState<string[]>(() => splitTeams(players.length)[1].map((i) => players[i].id));
  const teams: [number[], number[]] = [[], []];
  players.forEach((p, i) => teams[teamB.includes(p.id) ? 1 : 0].push(i));
  const [stage, setStage] = useState<Stage>({ kind: 'teams' });
  const [g, setG] = useState<Game | null>(null);
  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState(false);
  const [ending, setEnding] = useState(false);
  // One button after the other comes up in the same place.
  const guard = useTapGuard();
  const playing = stage.kind !== 'teams';
  usePlaying(playing);
  useCrewButton(playing ? null : 'crew');
  useResetButton(playing && g?.winner == null ? () => setAsking(true) : null);
  const won = g?.winner;
  useEffect(() => {
    if (won != null || ending) celebrate();
  }, [won, ending]);

  const restart = () => {
    setG(null);
    setStage({ kind: 'teams' });
    setDraft('');
    setEnding(false);
  };

  const screen = () => {
    if (g && (g.winner != null || ending)) {
      const w = g.winner ?? leader(g);
      return (
        <div className="bd">
          <div className="bd-head center">
            <span className="kicker">{t('{a} to {b}', { a: g.scores[0], b: g.scores[1] })}</span>
            <h2 className="bd-title big">{w === 'draw' ? t('A draw') : t('{team} wins', { team: teamName(w) })}</h2>
          </div>
          <Teams players={players} teams={g.teams} scores={g.scores} />
          <Finished game="reverse-charades" end />
          <EndActions again={restart} exit={exit} />
        </div>
      );
    }

    /* ---------- Teams ---------- */
    if (stage.kind === 'teams') {
      const move = (id: string) => setTeamB(teamB.includes(id) ? teamB.filter((x) => x !== id) : [...teamB, id]);
      return (
        <div className="bd">
          <div className="bd-head">
            <h2 className="bd-title">{t('Two teams')}</h2>
            <p className="lead">{t('Tap a player to move them to the other team.')}</p>
          </div>
          <div className="rc-teams">
            {([0, 1] as Team[]).map((k) => (
              <section key={k} className="rc-team" style={{ '--team': TEAM_COLOR[k] } as CSSProperties}>
                <h3 className="rc-team-name">{teamName(k)}</h3>
                {teams[k].map((i) => (
                  <Tap key={players[i].id} className="rc-member" onClick={() => move(players[i].id)}>
                    <span className="bd-avatar xs" style={{ background: players[i].color }}>
                      <Avatar name={players[i].name} color={players[i].color} photo={players[i].photo} />
                    </span>
                    <span className="rc-member-name">{players[i].name}</span>
                  </Tap>
                ))}
              </section>
            ))}
          </div>
          {!known && <p className="lead center">{t('Next everyone types in words, one after the other, without the others looking.')}</p>}
          <div className="sticky-action">
            <BigButton size="xl" disabled={!teamsReady(teams)} onClick={() => setStage({ kind: 'words', who: 0, words: [], more: false })}>
              {teamsReady(teams) ? t('On to the words') : t('Each team needs two players')}
            </BigButton>
          </div>
        </div>
      );
    }

    /* ---------- Words, typed in one player after the other ---------- */
    if (stage.kind === 'words') {
      const who = players[stage.who];
      const mine = cleanWords(stage.words).length;
      const add = () => {
        const w = cleanWords([draft])[0];
        if (!w) return;
        sfx.tick();
        setStage({ ...stage, words: [...stage.words, w] });
        setDraft('');
      };
      const last = stage.more || stage.who >= players.length - 1;
      const pool = g ? g.pool.length : 0;
      const next = () => {
        if (!guard.ready()) return;
        guard.mark();
        // What everyone typed so far, with a word still in the field.
        const words = [...stage.words, ...cleanWords([draft])];
        setDraft('');
        if (!last) return setStage({ ...stage, who: stage.who + 1, words });
        const fresh = g ? addWords(g, words) : newGame(teams, words);
        if (!fresh.pool.length) return buzz(20);
        setG(fresh);
        setStage({ kind: 'ready' });
      };
      return (
        <div className="bd rc rc-words" data-still>
          <div className="bd-head">
            <h2 className="bd-title">{stage.more ? t('More words') : t('{name}, your words', { name: who.name })}</h2>
            <p className="lead">{stage.more ? t('Anyone can add some. Keep them hidden from the guessers.') : t('Nobody else looks. Add as many as you like.')}</p>
          </div>
          <div className="rc-add">
            <input
              className="friends-input rc-input"
              value={draft}
              maxLength={MAX_WORD}
              enterKeyHint="done"
              autoComplete="off"
              aria-label={t('A word')}
              placeholder={t('A word')}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                // With a word: into the bowl, and on to the next one. Empty: the key closes the keyboard (lib/keyboard.ts).
                if (e.key !== 'Enter' || !draft.trim()) return;
                e.preventDefault();
                add();
              }}
            />
            <BigButton size="lg" variant="glass" disabled={!draft.trim()} onClick={add}>
              {t('Add')}
            </BigButton>
          </div>
          <p className="rc-count center" aria-live="polite">
            {t('Words in the bowl: {n}', { n: pool + mine })}
          </p>
          <div className="sticky-action">
            <BigButton size="xl" disabled={last && pool + mine === 0 && !draft.trim()} onClick={next}>
              {last ? t('Start the game') : t('Pass the phone to {name}', { name: players[stage.who + 1].name })}
            </BigButton>
          </div>
        </div>
      );
    }

    if (!g) return null;
    const guesser = players[guesserOf(g)];
    const team = g.team;

    /* ---------- Before a turn: the phone goes to an actor ---------- */
    if (stage.kind === 'ready') {
      return (
        <div className="bd rc" style={{ '--team': TEAM_COLOR[team] } as CSSProperties}>
          <Teams players={players} teams={g.teams} scores={g.scores} on={team} />
          <section className="panel rc-call">
            <span className="kicker">{teamName(team)}</span>
            <h2 className="bd-title">{t('{name} guesses', { name: guesser.name })}</h2>
            <p className="lead">{t('Give the phone to someone else in the team. {name} must not see the screen.', { name: guesser.name })}</p>
          </section>
          <div className="sticky-action">
            <BigButton
              size="xl"
              onClick={() => {
                if (!currentWord(g)) return setStage({ kind: 'empty', scored: 0, mid: false });
                sfx.pop();
                guard.mark();
                setStage({ kind: 'turn', scored: 0 });
              }}
            >
              {t('Start {n} seconds', { n: TURN_S })}
            </BigButton>
          </div>
        </div>
      );
    }

    if (stage.kind === 'turn') {
      return (
        <Turn
          g={g}
          stage={stage}
          team={team}
          onGot={() => {
            if (!guard.ready()) return;
            guard.mark();
            sfx.pop();
            buzz(10);
            const n = got(g);
            setG(n);
            if (n.winner != null) return;
            if (!currentWord(n)) setStage({ kind: 'empty', scored: stage.scored + 1, mid: true });
            else setStage({ ...stage, scored: stage.scored + 1 });
          }}
          onTime={() => {
            guard.mark();
            sfx.tick();
            setStage({ kind: 'times-up', scored: stage.scored });
          }}
        />
      );
    }

    if (stage.kind === 'empty') {
      return (
        <div className="bd rc">
          <div className="bd-head center">
            <span className="kicker">{t('This turn: +{n}', { n: stage.scored })}</span>
            <h2 className="bd-title">{t('No words left')}</h2>
            <p className="lead">{t('Add more words to play on, or end the game here.')}</p>
          </div>
          <Teams players={players} teams={g.teams} scores={g.scores} />
          <div className="sticky-action rc-two">
            <BigButton size="lg" variant="glass" onClick={() => setEnding(true)}>
              {t('End game')}
            </BigButton>
            <BigButton
              size="lg"
              onClick={() => {
                // A turn that ran out of words is over; the other team plays next.
                if (stage.mid) setG(endTurn(g));
                setStage({ kind: 'words', who: 0, words: [], more: true });
              }}
            >
              {t('Add words')}
            </BigButton>
          </div>
        </div>
      );
    }

    // Time's up.
    const other: Team = team === 0 ? 1 : 0;
    return (
      <div className="bd rc">
        <div className="bd-head center">
          <span className="kicker">{t('Time’s up')}</span>
          <h2 className="bd-title">{t('{team}: +{n} this turn', { team: teamName(team), n: stage.scored })}</h2>
        </div>
        <Teams players={players} teams={g.teams} scores={g.scores} />
        <div className="sticky-action">
          <BigButton
            size="xl"
            variant="light"
            onClick={() => {
              if (!guard.ready()) return;
              setG(endTurn(g));
              setStage({ kind: 'ready' });
            }}
          >
            {t('Next: {team}', { team: teamName(other) })}
          </BigButton>
        </div>
      </div>
    );
  };

  return (
    <>
      {screen()}
      {asking && (
        <Alert
          title={t('Start over?')}
          text={t('The teams, the words and the score start again.')}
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

/** The running turn: the word for the actors, the clock, and Got it. */
function Turn({ g, stage, team, onGot, onTime }: { g: Game; stage: { scored: number }; team: Team; onGot: () => void; onTime: () => void }) {
  const [left, setLeft] = useState(TURN_S);
  // Milliseconds left; the clock waits while Shot-o-Clock is over the game (lib/hold.ts).
  const rest = useRef(TURN_S * 1000);
  const held = useHeld();
  const timeRef = useRef(onTime);
  timeRef.current = onTime;
  useEffect(() => {
    if (held) return;
    const ends = Date.now() + rest.current;
    const id = window.setInterval(() => setLeft(Math.max(0, Math.ceil((ends - Date.now()) / 1000))), 200);
    const end = window.setTimeout(() => timeRef.current(), Math.max(0, rest.current));
    return () => {
      window.clearInterval(id);
      window.clearTimeout(end);
      rest.current = ends - Date.now();
    };
  }, [held]);
  const word = currentWord(g);
  return (
    <div className="bd rc" style={{ '--team': TEAM_COLOR[team] } as CSSProperties}>
      <div className="rc-clock-row">
        <span className={`rc-clock${left <= 5 ? ' low' : ''}`} aria-live="off">
          {left}
        </span>
        <span className="rc-scored">{t('This turn: +{n}', { n: stage.scored })}</span>
      </div>
      <section className="panel rc-word-card">
        <span className="kicker">{t('Act it out, all together')}</span>
        <p className="rc-word" key={word ?? ''}>
          {word}
        </p>
        <span className="rc-note">{t('No pointing, no spelling, no skipping.')}</span>
      </section>
      <div className="sticky-action">
        <BigButton size="xl" onClick={onGot}>
          {t('Guessed')}
        </BigButton>
      </div>
    </div>
  );
}

/** Both teams with their score; the team on turn stands out. */
function Teams({ players, teams, scores, on }: { players: Player[]; teams: [number[], number[]]; scores: [number, number]; on?: Team }) {
  return (
    <div className="rc-board">
      {([0, 1] as Team[]).map((k) => (
        <div key={k} className={`rc-board-team${on === k ? ' on' : ''}`} style={{ '--team': TEAM_COLOR[k] } as CSSProperties}>
          <span className="rc-board-name">{teamName(k)}</span>
          <span className="rc-board-score">{t('{n} of {total}', { n: scores[k], total: TARGET })}</span>
          <span className="rc-board-who">{teams[k].map((i) => players[i]?.name).join(', ')}</span>
        </div>
      ))}
    </div>
  );
}
