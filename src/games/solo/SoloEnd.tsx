import { useEffect } from 'react';
import BigButton from '../../components/BigButton';
import Finished from '../../components/Finished';
import { t } from '../../i18n';
import { useEnded } from '../../lib/turn';
import { finishGame } from '../../progress/sessions';

/** The end of a patience game: how it went, and again or out. */
export default function SoloEnd({ game, won, title, lead, kicker, onAgain, exit }: { game: string; won: boolean; title: string; lead?: string; kicker?: string; onAgain: () => void; exit: () => void }) {
  useEnded();
  // A deck played out unsolved is still a normal end for the server (no stats here, as before).
  useEffect(() => {
    if (!won) void finishGame(game);
  }, [game, won]);
  return (
    <div className="bd">
      {won && <Finished game={game} end solved />}
      <div className="bd-head center">
        <span className="kicker">{kicker ?? (won ? t('Solved') : t('Game over'))}</span>
        <h2 className="bd-title big">{title}</h2>
        {lead && <p className="lead">{lead}</p>}
      </div>
      <div className="sticky-action stack">
        <BigButton size="xl" onClick={onAgain}>
          {t('Play again')}
        </BigButton>
        <BigButton variant="glass" onClick={exit}>
          {t('Back to games')}
        </BigButton>
      </div>
    </div>
  );
}
