import { useEffect } from 'react';
import EndActions from '../../components/EndActions';
import { t } from '../../i18n';
import { celebrate } from '../../lib/fx';
import type { Player } from '../../state/AppState';
import Finished from '../../components/Finished';
import Avatar from '../../components/Avatar';
import Glyph from '../../components/Glyph';

export interface RideStats {
  attempt: number;
  drunk: number;
  drawn: number;
}

/** The bus has arrived: shared finish screen for every ride variant. */
export default function RideFinish({
  driver,
  stats,
  daily,
  onPlayAgain,
  onExit,
}: {
  driver: Player;
  stats: RideStats;
  /** A daily challenge: this phone's best of the day, and whether this ride set it. */
  daily?: { best: number; isBest: boolean } | null;
  /** Without these (a room's guest), the phone waits for the host. */
  onPlayAgain?: () => void;
  onExit?: () => void;
}) {
  useEffect(() => celebrate(), []);
  const fails = stats.attempt - 1;
  return (
    <div className="bd driver">
      <div className="driver-hero pop-in">
        <span className="driver-bus">
          <Glyph name="finish" />
        </span>
        <span className="bd-avatar xl" style={{ background: driver.color }}>
          <Avatar name={driver.name} color={driver.color} photo={driver.photo} />
        </span>
      </div>
      <div className="bd-head center">
        <span className="kicker">{daily ? t('Daily challenge') : t('Ride complete')}</span>
        <h2 className="bd-title big">{t('{name} made it', { name: driver.name })}</h2>
        <p className="lead">
          {fails === 0
            ? t('First try. Legend.')
            : fails === 1
              ? stats.drunk === 1
                ? t('{fails} restart and 1 sip later.', { fails })
                : t('{fails} restart and {sips} sips later.', { fails, sips: stats.drunk })
              : t('{fails} restarts and {sips} sips later.', { fails, sips: stats.drunk })}
        </p>
        {daily && (
          <p className="lead">
            {daily.isBest ? t('Your best today: {n} cards.', { n: daily.best }) : t('{n} cards. Your best today: {best} cards.', { n: stats.drawn, best: daily.best })}
          </p>
        )}
      </div>
      <div className="stats">
        <div className="stat">
          <span className="stat-label">{t('Attempts')}</span>
          <span className="stat-value">{stats.attempt}</span>
        </div>
        <div className="stat">
          <span className="stat-label">{t('Sips drunk')}</span>
          <span className="stat-value">{stats.drunk}</span>
        </div>
        <div className="stat wide">
          <span className="stat-label">{t('Cards flipped')}</span>
          <span className="stat-value">{stats.drawn}</span>
        </div>
      </div>
      <Finished game="bus-driver" end />
      <EndActions again={onPlayAgain} exit={onExit} />
    </div>
  );
}
