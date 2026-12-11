import type { ReactNode } from 'react';
import { t } from '../i18n';
import BackToNight from './BackToNight';
import BigButton from './BigButton';

/**
 * The buttons at the bottom of a game's end screen, the same in every game: the way on first (large,
 * "Play again" unless the game says otherwise), then the game's own extras, then "Back to games". In
 * a room only the host gets the buttons (pass neither `again` nor `exit`): everyone else reads that
 * the host decides, instead of an empty bottom.
 */
export default function EndActions({ again, againLabel, exit, children, waiting }: {
  again?: () => void;
  /** Already translated; "Play again" by default. */
  againLabel?: string;
  exit?: () => void;
  /** The game's own extra buttons ("Change the rules", "Pick other players"), between the two. */
  children?: ReactNode;
  /** What a room's other phones read while the host decides; "Waiting for the host…" by default. */
  waiting?: string;
}) {
  return (
    <div className="sticky-action stack end-actions">
      {again && (
        <BigButton size="xl" onClick={again}>
          {againLabel ?? t('Play again')}
        </BigButton>
      )}
      {children}
      {(again || exit) && <BackToNight />}
      {exit && (
        <BigButton variant="glass" onClick={exit}>
          {t('Back to games')}
        </BigButton>
      )}
      {!again && !exit && !children && <p className="lead center">{waiting ?? t('Waiting for the host…')}</p>}
    </div>
  );
}
