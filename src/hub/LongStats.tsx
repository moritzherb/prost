import { useMemo } from 'react';
import { GameGlyph } from '../home/AppIcon';
import { findGame, GAMES } from '../games/registry';
import { getLang, t, tx } from '../i18n';
import { loadHistory } from '../lib/stats';
import { useFeature } from '../premium/catalog';
import { HubRow, HubSection } from './HubPage';
import { longStats } from './longStats';

const WEEKDAYS = [tx('Sundays'), tx('Mondays'), tx('Tuesdays'), tx('Wednesdays'), tx('Thursdays'), tx('Fridays'), tx('Saturdays')];

const locale = () => (getLang() === 'de' ? 'de-DE' : 'en-GB');
const date = (at: number | string) => new Date(typeof at === 'string' ? `${at}T12:00:00` : at).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });

/** My Profile's long-term stats (spec §5.2, Premium): from the history of games finished on this phone. */
export default function LongStats() {
  const feature = useFeature('profile.long-term-stats');
  const s = useMemo(() => longStats(loadHistory()), []);
  if (!feature.unlocked) {
    return (
      <HubSection>
        <HubRow icon="trophy" label={t('Long-term stats')} hint={t('Every game night, your records and trends, game by game')} locked onClick={feature.gate(() => undefined)} />
      </HubSection>
    );
  }
  if (!s.since) {
    return (
      <>
        <h2 className="section-title">{t('Long-term stats')}</h2>
        <p className="fine-print">{t('Nothing recorded yet. Every game you finish from now on counts here.')}</p>
      </>
    );
  }
  return (
    <>
      <h2 className="section-title">{t('Long-term stats')}</h2>
      <div className="profile-stats">
        <div className="stat-tile">
          <span className="stat-num">{s.nights}</span>
          <span className="stat-label">{t('Game nights')}</span>
        </div>
        <div className="stat-tile">
          <span className="stat-num">{t('{n} of {all}', { n: s.tried, all: GAMES.length })}</span>
          <span className="stat-label">{t('Games tried')}</span>
        </div>
        {s.bestNight && (
          <div className="stat-tile">
            <span className="stat-num">{s.bestNight.games}</span>
            <span className="stat-label">{t('Most games in one night ({date})', { date: date(s.bestNight.night) })}</span>
          </div>
        )}
        {s.weekday != null && (
          <div className="stat-tile">
            <span className="stat-num stat-word">{t(WEEKDAYS[s.weekday])}</span>
            <span className="stat-label">{t('Your favourite night')}</span>
          </div>
        )}
      </div>

      {s.trends.length > 0 && (
        <>
          <h3 className="section-title">{t('The last 30 days')}</h3>
          <ul className="profile-games">
            {s.trends.slice(0, 6).map((tr) => {
              const g = findGame(tr.game);
              if (!g) return null;
              const diff = tr.now - tr.before;
              return (
                <li key={tr.game}>
                  <span className="profile-game-emoji">
                    <GameGlyph game={g} />
                  </span>
                  <span className="profile-game-name">{t(g.name)}</span>
                  <span className="profile-game-n" title={t('{n} in the 30 days before', { n: tr.before })}>
                    {t('{n}×', { n: tr.now })}
                    {diff !== 0 && <span className={`stat-trend ${diff > 0 ? 'up' : 'down'}`}>{diff > 0 ? `+${diff}` : diff}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <h3 className="section-title">{t('Recent games')}</h3>
      <ul className="profile-games">
        {s.recent.slice(0, 5).map((e, i) => {
          const g = findGame(e.g);
          if (!g) return null;
          return (
            <li key={`${e.at}-${i}`}>
              <span className="profile-game-emoji">
                <GameGlyph game={g} />
              </span>
              <span className="profile-game-name">{t(g.name)}</span>
              <span className="profile-game-n">{new Date(e.at).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })}</span>
            </li>
          );
        })}
      </ul>
      <p className="fine-print">{t('Counted on this phone since {date}. Wins and drinks aren’t counted here.', { date: date(s.since) })}</p>
    </>
  );
}
