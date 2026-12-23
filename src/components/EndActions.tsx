import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { t } from '../i18n';
import { onDelivered } from '../progress/sessions';
import BackToNight from './BackToNight';
import BigButton from './BigButton';

// Loaded once the server has taken a finish: nothing of it is in the start-up script.
const GameReward = lazy(() => import('../economy/GameReward'));

/** The session of the game this end screen finished, once the server has taken it. */
export function useDelivered() {
  const [session, setSession] = useState<string | null>(null);
  useEffect(() => onDelivered((d) => setSession(d.session)), []);
  return session;
}

/**
 * The buttons at the bottom of a game's end screen, the same in every game: the way on first (large,
 * "Play again" unless the game says otherwise), then the game's own extras, then "Back to games". In
 * a room only the host gets the buttons (pass neither `again` nor `exit`): everyone else reads that
 * the host decides, instead of an empty bottom.
 */
export default function EndActions({ again, againLabel, exit, children, waiting, delivered = null }: {
  again?: () => void;
  /** Already translated; "Play again" by default. */
  againLabel?: string;
  exit?: () => void;
  /** The game's own extra buttons ("Change the rules", "Pick other players"), between the two. */
  children?: ReactNode;
  /** What a room's other phones read while the host decides; "Waiting for the host…" by default. */
  waiting?: string;
  /** The session, in a game that shows its win before these buttons and may have heard of it by then (useDelivered). */
  delivered?: string | null;
}) {
  const session = useDelivered() ?? delivered;
  return (
    <div className="sticky-action stack end-actions">
      {session && (
        <Suspense fallback={null}>
          <GameReward key={session} session={session} />
        </Suspense>
      )}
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
