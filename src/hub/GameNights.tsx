import { useState } from 'react';
import BigButton from '../components/BigButton';
import Glyph from '../components/Glyph';
import Sheet from '../components/Sheet';
import Stepper from '../components/Stepper';
import { GameGlyph } from '../home/AppIcon';
import { findGame, GAMES } from '../games/registry';
import type { GameDefinition } from '../games/types';
import { PlusIcon } from '../components/Icons';
import { getLang, t, tx } from '../i18n';
import { navigate, paths } from '../lib/router';
import { usePersistentState } from '../lib/storage';
import { useFeature } from '../premium/catalog';
import {
  cleanActive,
  followEdit,
  cleanNights,
  duplicate,
  MAX_GAMES,
  MAX_MINUTES,
  MAX_NIGHTS,
  MIN_MINUTES,
  move,
  NAME_MAX,
  newNight,
  nextDate,
  REPEATS,
  todayString,
  type ActiveNight,
  type GameNight,
  type Repeat,
} from './gameNights';
import { HubPage, HubRow, HubSection } from './HubPage';
import { shareGameNight } from '../net/social';

const REPEAT_NAME: Record<Repeat, string> = { none: tx('Once'), weekly: tx('Every week'), fortnightly: tx('Every 2 weeks'), monthly: tx('Every month') };

/** How a game is played: on one phone, each on their own, or either. */
const howPlayed = (g: GameDefinition) => (g.component ? (g.online ? t('One phone, or each on their own') : t('One phone')) : t('Each on their own phone'));

const randomId = () => Math.random().toString(36).slice(2, 10);

/** "2 h 30 min" / "45 min". */
export function duration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return t('{m} min', { m });
  return m ? t('{h} h {m} min', { h, m }) : t('{h} h', { h });
}

const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(getLang() === 'de' ? 'de-DE' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/** A plan's line under its name: how many games, how long, when next. */
function summary(n: GameNight, today: string) {
  const next = nextDate(n, today);
  return [t('{n} games', { n: n.games.length }), duration(n.minutes), next && (n.time ? `${day(next)}, ${n.time}` : day(next))].filter(Boolean).join(' · ');
}

/** Game Nights (spec §7.2, 4 and §9): start playing (free), and plan nights of several games (Premium). */
export default function GameNights() {
  const planner = useFeature('game-nights.planner');
  const [nights, setNights] = usePersistentState<GameNight[]>('game-nights', [], cleanNights);
  const [rawActive, setActive] = usePersistentState<ActiveNight | null>('game-night-active', null);
  const active = cleanActive(rawActive, nights);
  const [editing, setEditing] = useState<string | null>(null);
  const today = todayString();
  const night = nights.find((n) => n.id === editing) ?? null;
  const running = active && nights.find((n) => n.id === active.id);

  const update = (n: GameNight) => {
    const before = nights.find((x) => x.id === n.id);
    // The night being played: keep its place on the game that was up.
    if (active?.id === n.id && before && before.games !== n.games) setActive(followEdit(active, before.games, n.games));
    setNights(nights.map((x) => (x.id === n.id ? n : x)));
  };
  const start = (n: GameNight) => {
    setActive({ id: n.id, at: 0 });
    setEditing(null);
    navigate(paths.game(n.games[0]));
  };

  return (
    <HubPage title={t('Game Nights')} lead={t('Start playing now, or plan a whole night of games.')}>
      {running && active && (
        <section className="section hub-section">
          <h2 className="section-title">{t('Tonight: {name}', { name: running.name || t('Game night') })}</h2>
          <div className="hub-card">
            <ol className="gn-steps" aria-label={t('Games')}>
              {running.games.map((id, i) => {
                const g = findGame(id)!;
                return (
                  <li key={`${id}-${i}`} className={i === active.at ? 'on' : i < active.at ? 'done' : ''} aria-current={i === active.at ? 'step' : undefined}>
                    <span className="gn-glyph" aria-hidden="true">
                      <GameGlyph game={g} />
                    </span>
                    <span className="gn-name">{t(g.name)}</span>
                    {i < active.at && <Glyph name="check" aria-label={t('Played')} />}
                  </li>
                );
              })}
            </ol>
            <BigButton onClick={() => navigate(paths.game(running.games[active.at]))}>{t('Play {game}', { game: t(findGame(running.games[active.at])!.name) })}</BigButton>
            <div className="gn-actions">
              {active.at + 1 < running.games.length && (
                <button type="button" className="chip" onClick={() => setActive({ id: running.id, at: active.at + 1 })}>
                  {t('Next game')}
                </button>
              )}
              <button
                type="button"
                className="chip"
                onClick={() => {
                  // Played to its last game: friends see the night in their feed.
                  if (active.at === running.games.length - 1) shareGameNight(running.games.length);
                  setActive(null);
                }}
              >
                {t('End the night')}
              </button>
            </div>
          </div>
        </section>
      )}

      <HubSection title={t('Play now')}>
        <HubRow icon="group" label={t('Who’s playing tonight?')} hint={t('The crew on this phone')} onClick={() => navigate(paths.players())} />
        <HubRow icon="people" label={t('Play together')} hint={t('Host a room, or join one with its code')} onClick={() => navigate(paths.room)} />
      </HubSection>

      <HubSection
        title={t('Your game nights')}
        note={planner.unlocked ? t('Plans stay on this phone. How long a night takes is a guess, not a timer.') : undefined}
      >
        {!planner.unlocked ? (
          <HubRow icon="calendar" label={t('Game Night Planner')} hint={t('Several games in an order, a time and a day')} locked onClick={planner.gate(() => undefined)} />
        ) : (
          <>
            {nights.map((n) => (
              <HubRow key={n.id} icon="calendar" label={n.name || t('Game night')} hint={summary(n, today)} onClick={() => setEditing(n.id)} />
            ))}
            {nights.length < MAX_NIGHTS && (
              <HubRow
                icon={<PlusIcon />}
                label={t('New game night')}
                onClick={() => {
                  const n = newNight(randomId());
                  setNights([...nights, n]);
                  setEditing(n.id);
                }}
              />
            )}
          </>
        )}
      </HubSection>

      <Sheet open={!!night && planner.unlocked} onClose={() => setEditing(null)} title={night?.name || t('Game night')} closeLabel={t('Done')} tall>
        {night && (
          <NightEditor
            key={night.id}
            night={night}
            canCopy={nights.length < MAX_NIGHTS}
            onChange={update}
            onStart={() => start(night)}
            onCopy={() => {
              const copy = duplicate(night, randomId(), t('{name} (copy)', { name: night.name || t('Game night') }));
              setNights([...nights, copy]);
              setEditing(copy.id);
            }}
            onDelete={() => {
              setNights(nights.filter((x) => x.id !== night.id));
              if (active?.id === night.id) setActive(null);
              setEditing(null);
            }}
          />
        )}
      </Sheet>
    </HubPage>
  );
}

function NightEditor({ night, canCopy, onChange, onStart, onCopy, onDelete }: { night: GameNight; canCopy: boolean; onChange: (n: GameNight) => void; onStart: () => void; onCopy: () => void; onDelete: () => void }) {
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch: Partial<GameNight>) => onChange({ ...night, ...patch });
  return (
    <div className="gn-editor">
      <label className="me-field">
        <span className="me-label">{t('Name')}</span>
        <input className="me-input" value={night.name} maxLength={NAME_MAX} placeholder={t('Game night')} onChange={(e) => set({ name: e.target.value })} />
      </label>

      <h3 className="section-title">{t('Games')}</h3>
      {night.games.length ? (
        <ol className="gn-list">
          {night.games.map((id, i) => {
            const g = findGame(id)!;
            return (
              <li key={`${id}-${i}`}>
                <span className="gn-glyph" aria-hidden="true">
                  <GameGlyph game={g} />
                </span>
                <span className="gn-text">
                  <span className="gn-name">{t(g.name)}</span>
                  <span className="setting-hint">{howPlayed(g)}</span>
                </span>
                <button type="button" className="gn-btn" aria-label={t('Move {game} up', { game: t(g.name) })} disabled={i === 0} onClick={() => set({ games: move(night.games, i, -1) })}>
                  <Glyph name="up" />
                </button>
                <button type="button" className="gn-btn" aria-label={t('Move {game} down', { game: t(g.name) })} disabled={i === night.games.length - 1} onClick={() => set({ games: move(night.games, i, 1) })}>
                  <Glyph name="down" />
                </button>
                <button type="button" className="gn-btn" aria-label={t('Remove {game}', { game: t(g.name) })} onClick={() => set({ games: night.games.filter((_, k) => k !== i) })}>
                  <Glyph name="times" />
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="fine-print">{t('No games yet. Add the ones you want to play, in their order.')}</p>
      )}
      {night.games.length < MAX_GAMES && (
        <button type="button" className="chip gn-add" onClick={() => setAdding(true)}>
          {t('Add a game')}
        </button>
      )}

      <h3 className="section-title">{t('When')}</h3>
      <Stepper label={t('How long')} value={night.minutes} min={MIN_MINUTES} max={MAX_MINUTES} step={15} name={duration} onChange={(minutes) => set({ minutes })} />
      <div className="gn-when">
        <label className="me-field">
          <span className="me-label">{t('Day')}</span>
          <input className="me-input" type="date" value={night.date ?? ''} onChange={(e) => set({ date: e.target.value || null })} />
        </label>
        <label className="me-field">
          <span className="me-label">{t('Time')}</span>
          <input className="me-input" type="time" value={night.time ?? ''} onChange={(e) => set({ time: e.target.value || null })} />
        </label>
      </div>
      <div className="seg two gn-repeat" role="radiogroup" aria-label={t('Repeat')}>
        {REPEATS.map((r) => (
          <button key={r} type="button" role="radio" aria-checked={night.repeat === r} className={`seg-btn${night.repeat === r ? ' active' : ''}`} onClick={() => set({ repeat: r })}>
            <span className="seg-main">{t(REPEAT_NAME[r])}</span>
          </button>
        ))}
      </div>

      <div className="gn-foot">
        <BigButton disabled={!night.games.length} onClick={onStart}>
          {t('Start the night')}
        </BigButton>
        <div className="gn-actions">
          {canCopy && (
            <button type="button" className="chip" onClick={onCopy}>
              {t('Duplicate')}
            </button>
          )}
          <button type="button" className="chip chip-remove" onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}>
            {confirmDelete ? t('Tap again to delete') : t('Delete')}
          </button>
        </div>
      </div>

      <Sheet open={adding} onClose={() => setAdding(false)} title={t('Add a game')} closeLabel={t('Done')} tall>
        <div className="settings-list">
          {GAMES.map((g) => (
            <HubRow
              key={g.id}
              icon={<GameGlyph game={g} />}
              label={t(g.name)}
              hint={howPlayed(g)}
              onClick={() => {
                set({ games: [...night.games, g.id].slice(0, MAX_GAMES) });
                setAdding(false);
              }}
            />
          ))}
        </div>
      </Sheet>
    </div>
  );
}
