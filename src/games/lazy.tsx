import { Component, use, type ComponentType, type ReactNode } from 'react';
import BigButton from '../components/BigButton';
import { SkeletonGroup, SkeletonText, Skeleton } from '../components/Skeleton';
import { t } from '../i18n';
import type { GameDefinition } from './types';

/** A game screen that is loaded on demand (its own file), with `load()` to fetch it ahead of time. */
export type LazyGame<P extends object> = ComponentType<P> & { load: () => Promise<ComponentType<P>> };

/** Raised when a game's file can't be fetched (offline and not cached, or a new version in between). */
export class GameLoadError extends Error {
  name = 'GameLoadError';
  /** Forget the failed try, so the next render fetches the file again. */
  retry: () => void;
  constructor(message: string, retry: () => void) {
    super(message);
    this.retry = retry;
  }
}

/**
 * A game screen in its own file. Once loaded it renders straight away, without a Suspense pass, so
 * a game opened from its info page (which loads it) never shows a loading state.
 */
export function lazyGame<P extends object>(factory: () => Promise<{ default: ComponentType<P> }>): LazyGame<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const load = () =>
    (pending ??= factory().then(
      (m) => (loaded = m.default),
      (e: unknown) => {
        // The failed try stays until "Try again" (else every render would fetch again, never failing).
        throw new GameLoadError(e instanceof Error ? e.message : String(e), () => (pending = null));
      },
    ));
  function Game(props: P) {
    const Screen = loaded ?? use(load());
    return <Screen {...props} />;
  }
  return Object.assign(Game, { load });
}

/** Fetch these screens ahead of time. A failed fetch is forgotten: opening the screen tries again. */
export const loadAhead = (...screens: unknown[]): Promise<unknown> =>
  Promise.all(screens.map((c) => (c as Partial<LazyGame<object>> | undefined)?.load?.().catch((e: unknown) => e instanceof GameLoadError && e.retry())));

/** Fetch a game's screens ahead of time (its info page, the room). Failures show when it opens. */
export const loadGame = (game: Pick<GameDefinition, 'component' | 'online'>) => loadAhead(game.component, game.online);

/** What shows while a game's file is on its way (fades in late, see .skel). */
export function GameLoading() {
  return (
    <SkeletonGroup>
      <div className="game-loading">
        <Skeleton width="55%" height="1.6em" />
        <SkeletonText lines={2} />
        <Skeleton width="100%" height="9rem" />
      </div>
    </SkeletonGroup>
  );
}

/**
 * Around a game screen: a file that failed to load gets "Try again" and a way back. Any other
 * error is the game's own and goes on to the app's error screen.
 */
export class GameLoadBoundary extends Component<{ children: ReactNode; onBack: () => void }, { error: unknown }> {
  state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    // Thrown again from here, it reaches the next boundary up (the app's crash screen).
    if (!(error instanceof GameLoadError)) throw error;
    return (
      <div className="game-load-failed">
        <div className="connecting">
          <h2 className="bd-title">{t('The game didn’t load.')}</h2>
          <p className="lead">{t('Check the connection and try again.')}</p>
        </div>
        <div className="sticky-action stack">
          <BigButton
            onClick={() => {
              error.retry();
              this.setState({ error: null });
            }}
          >
            {t('Try again')}
          </BigButton>
          <BigButton variant="glass" onClick={this.props.onBack}>
            {t('Back to games')}
          </BigButton>
        </div>
      </div>
    );
  }
}
