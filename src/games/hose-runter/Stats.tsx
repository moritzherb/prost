import { getLang, t } from '../../i18n';
import { Locked } from '../../premium/PremiumLock';
import { useMay } from '../../premium/RulesBits';
import { loadStats, summary } from './stats';

/** "Your stats" in the lobby: open with Premium, a locked row for everyone else. */
export default function HoseStats({ myId }: { myId: string }) {
  const may = useMay();
  if (!may('hose-runter.stats')) {
    return (
      <section className="section">
        <h3 className="section-title">{t('Your stats')}</h3>
        <Locked feature="hose-runter.stats" locked className="preset-locked">
          <span className="preset-locked-title">{t('Wins, lives lost, your best game and everyone you played with')}</span>
        </Locked>
      </section>
    );
  }
  const s = summary(loadStats(), myId);
  const average = s.average.toLocaleString(getLang(), { maximumFractionDigits: 1 });
  return (
    <section className="section">
      <h3 className="section-title">{t('Your stats')}</h3>
      {s.games === 0 && s.players.length === 0 ? (
        <p className="fine-print">{t('Nothing yet: every game you finish on this phone counts.')}</p>
      ) : (
        <>
          <div className="panel nf-opts solo-stats">
            <span>{t('Games: {n}', { n: s.games })}</span>
            <span>{t('Wins: {n} ({rate}%)', { n: s.wins, rate: s.rate })}</span>
            <span>{t('Losses: {n}', { n: s.losses })}</span>
            <span>{t('Lives lost: {n} ({average} per game)', { n: s.lost, average })}</span>
            <span>{s.best == null ? t('Fewest lives lost in a win: –') : t('Fewest lives lost in a win: {n}', { n: s.best })}</span>
          </div>
          {s.players.length > 0 && (
            <ul className="panel solo-stats hr-stats-players">
              {s.players.map((p) => (
                <li key={p.id}>
                  <span className="hr-stats-name">{p.name}</span>
                  <span>{t('Games: {games}, wins: {wins}, lives lost: {lost}', { games: p.games, wins: p.wins, lost: p.lost })}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
