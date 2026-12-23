import { useEffect, useState } from 'react';
import BigButton from '../components/BigButton';
import Glyph from '../components/Glyph';
import Sheet from '../components/Sheet';
import { GameGlyph } from '../home/AppIcon';
import { findGame, GAMES } from '../games/registry';
import type { GameDefinition } from '../games/types';
import { PlusIcon } from '../components/Icons';
import { t } from '../i18n';
import { navigate, paths } from '../lib/router';
import { usePersistentState } from '../lib/storage';
import { useFeature } from '../premium/catalog';
import {
  cleanActive,
  followEdit,
  cleanNights,
  MAX_GAMES,
  MAX_NIGHTS,
  move,
  NAME_MAX,
  newNight,
  type ActiveNight,
  type GameNight,
} from './gameNights';
import { HubPage, HubRow, HubSection } from './HubPage';
import { shareGameNight } from '../net/social';
import { nightChanged } from '../shot/config';
import { RowIcon } from '../components/Icons';

/** How a game is played: on one phone, each on their own, or either. */
const howPlayed = (g: GameDefinition) => (g.component ? (g.online ? t('One phone, or each on their own') : t('One phone')) : t('Each on their own phone'));

const randomId = () => Math.random().toString(36).slice(2, 10);

/** A plan's line under its name: how many games. */
const summary = (n: GameNight) => t('{n} games', { n: n.games.length });

/** Game Nights (spec §7.2, 4 and §9): start playing (free), and plan nights of several games (Premium). */
export default function GameNights() {
  const planner = useFeature('game-nights.planner');
  const [nights, setNights] = usePersistentState<GameNight[]>('game-nights', [], cleanNights);
  const [rawActive, setActive] = usePersistentState<ActiveNight | null>('game-night-active', null);
  const active = cleanActive(rawActive, nights);
  const [editing, setEditing] = useState<string | null>(null);
  const night = nights.find((n) => n.id === editing) ?? null;
  // The first tap on the bin only asks; the second deletes.
  const [sure, setSure] = useState(false);
  useEffect(() => setSure(false), [editing]);
  const running = active && nights.find((n) => n.id === active.id);
  // Shot-o-Clock follows the night (on with it, off when it ends) at once, not on its next look.
  const shotKey = `${running?.id}:${active?.since}:${running?.shot}`;
  useEffect(() => void nightChanged(), [shotKey]);

  const update = (n: GameNight) => {
    const before = nights.find((x) => x.id === n.id);
    // The night being played: keep its place on the game that was up.
    if (active?.id === n.id && before && before.games !== n.games) setActive(followEdit(active, before.games, n.games));
    setNights(nights.map((x) => (x.id === n.id ? n : x)));
  };
  const start = (n: GameNight) => {
    setActive({ id: n.id, at: 0, since: Date.now() });
    // Straight to the first game: this page, and the sheet on it, go with the route (no closing animation to glitch).
    navigate(paths.game(n.games[0]), paths.hub('game-nights'));
  };

  return (
    <HubPage centred title={t('Game Nights')} lead={t('Start playing now, or plan a whole night of games.')}>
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
            <BigButton onClick={() => navigate(paths.game(running.games[active.at]), paths.hub('game-nights'))}>{t('Play {game}', { game: t(findGame(running.games[active.at])!.name) })}</BigButton>
            <div className="gn-actions">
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
              {active.at + 1 < running.games.length && (
                <button type="button" className="chip" onClick={() => setActive({ ...active, at: active.at + 1 })}>
                  {t('Next game')}
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      <HubSection title={t('Play now')}>
        <HubRow icon="group" label={t('Who’s playing tonight?')} hint={t('The crew on this phone')} onClick={() => navigate(paths.players(), paths.hub('game-nights'))} />
        <HubRow icon="people" label={t('Play together')} hint={t('Host a room, or join one with its code')} onClick={() => navigate(paths.room, paths.hub('game-nights'))} />
      </HubSection>

      <HubSection
        title={t('Your game nights')}
        note={planner.unlocked ? t('Plans stay on this phone.') : undefined}
      >
        {!planner.unlocked ? (
          <HubRow icon="calendar" label={t('Game Night Planner')} hint={t('Several games in the order you want')} locked onClick={planner.gate(() => undefined)} />
        ) : (
          <>
            {nights.map((n) => (
              <HubRow key={n.id} icon="calendar" label={n.name || t('Game night')} hint={summary(n)} onClick={() => setEditing(n.id)} />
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

      <Sheet
        open={!!night && planner.unlocked}
        onClose={() => setEditing(null)}
        title={
          <span className="gn-title">
            <span className="gn-title-text">{night?.name || t('Game night')}</span>
            {night && (
              <button
                type="button"
                className={`gn-del${sure ? ' sure' : ''}`}
                aria-label={sure ? t('Tap again to delete') : t('Delete')}
                onClick={() => {
                  if (!sure) return setSure(true);
                  setNights(nights.filter((x) => x.id !== night.id));
                  if (active?.id === night.id) setActive(null);
                  setEditing(null);
                }}
              >
                {sure ? t('Delete?') : <RowIcon name="trash" />}
              </button>
            )}
          </span>
        }
        closeLabel={t('Done')}
        tall
        action={
          night && (
            <BigButton disabled={!night.games.length} onClick={() => start(night)}>
              {t('Start the night')}
            </BigButton>
          )
        }
      >
        {night && <NightEditor key={night.id} night={night} onChange={update} />}
      </Sheet>
    </HubPage>
  );
}

function NightEditor({ night, onChange }: { night: GameNight; onChange: (n: GameNight) => void }) {
  const [adding, setAdding] = useState(false);
  const set = (patch: Partial<GameNight>) => onChange({ ...night, ...patch });
  return (
    <div className="gn-editor">
      <label className="me-field">
        <span className="me-label">{t('Name')}</span>
        <input enterKeyHint="done" className="me-input" value={night.name} maxLength={NAME_MAX} placeholder={t('Game night')} onChange={(e) => set({ name: e.target.value })} />
      </label>

      <button
        type="button"
        role="switch"
        aria-checked={!!night.shot}
        className={`setting-row gn-shot${night.shot ? ' on' : ''}`}
        onClick={() => set({ shot: !night.shot })}
      >
        <span className="setting-emoji" aria-hidden="true"><RowIcon name="alarm" /></span>
        <span className="setting-text">
          <span className="setting-label">{t('Shot-o-Clock')}</span>
          <span className="setting-hint">{t('Runs all night, whatever you play: every few minutes the screen turns a colour')}</span>
        </span>
        <span className="switch">
          <span className="switch-knob" />
        </span>
      </button>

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
