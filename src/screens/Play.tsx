import { Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import BigButton from '../components/BigButton';
import BackSign, { cardBack } from '../components/BackSign';
import BackToNight from '../components/BackToNight';
import CrewSheet from '../components/CrewSheet';
import { CrewContext } from '../components/Finished';
import { useTableDark } from '../lib/useTableDark';
import GameBar, { hasTable, isClean } from '../components/GameBar';
import RulesList from '../components/RulesList';
import Sheet from '../components/Sheet';
import { GameLoadBoundary, GameLoading } from '../games/lazy';
import type { GameDefinition } from '../games/types';
import { t } from '../i18n';
import { markPlayed } from '../lib/recent';
import { BarContext, CrewButtonContext, EndedContext, PlayingContext, ResetContext, TurnContext, type BarButton, type CrewButton, type TurnPlayer } from '../lib/turn';
import { usePageScrolls, usePlayingScreen, useStartAtTop } from '../lib/usePlayingScreen';
import { navigate, paths } from '../lib/router';
import { forgetSetups } from '../lib/storage';
import { useGameSession } from '../progress/useGameSession';
import { diceAhead } from '../lib/fx';
import { useWakeLock } from '../lib/wakeLock';
import { useApp } from '../state/AppState';

/** Wraps every game: same escape button, same rules button, the clean-table switch, screen stays awake. */
export default function Play({ game }: { game: GameDefinition }) {
  const { players, settings } = useApp();
  const [showRules, setShowRules] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [showCrew, setShowCrew] = useState(false);
  // The crew button: only while the game shows its setup menu (it says so).
  const [crewButton, setCrewButton] = useState<CrewButton>(null);
  const crewOpen = showCrew && !!crewButton;
  // The page behind the crew sheet stands still while names are added: it takes them once the sheet goes.
  const table = useRef(players);
  if (!crewOpen) table.current = players;
  // Who's on, named by the game: a bubble in the bar on a clean table.
  const [turn, setTurn] = useState<TurnPlayer | null>(null);
  // Whether the game is past its setup screen (a game that doesn't say: always).
  const [said, setPlaying] = useState<boolean | null>(null);
  const screen = useRef<HTMLElement>(null);
  const playing = usePlayingScreen(screen, said);
  const scrolls = usePageScrolls(screen);
  useTableDark(!!game && hasTable(game.id));
  // Whether it shows its end screen (no rules and no clean-table switch in the bar then).
  const [ended, setEnded] = useState(false);
  useStartAtTop(!!crewButton, ended);
  // A game's "start over" (see useResetButton).
  const [reset, setReset] = useState<{ run: () => void } | null>(null);
  // The options and undo buttons a game puts in the bar (see useBarButton).
  const [bar, setBarState] = useState<Partial<Record<'options' | 'undo', BarButton>>>({});
  const setBar = useCallback((id: 'options' | 'undo', b: BarButton | null) => setBarState((s) => ({ ...s, [id]: b ?? undefined })), []);
  const setResetFn = useCallback((run: (() => void) | null) => setReset(run ? { run } : null), []);
  useWakeLock();
  useEffect(diceAhead, []);
  // Quitting forgets the rules and modes picked: the next game starts classic.
  useEffect(() => forgetSetups, []);

  const Game = game.component;
  const playable =
    Game && (game.playersOptional || (players.length >= game.minPlayers && (game.picksPlayers || game.maxPlayers == null || players.length <= game.maxPlayers)));
  // Leaving a game (quit, or Back to games at the end) goes all the way home.
  const exit = () => navigate(paths.home);

  useEffect(() => {
    if (!playable) navigate(paths.game(game.id));
    else markPlayed(game.id);
  }, [playable, game.id]);
  useGameSession(game.id, !!playable, said);

  if (!playable) return null;

  return (
    <main ref={screen} className={`screen play-screen${hasTable(game.id) ? ' tabled' : ''}${isClean(game, settings.clean) ? ' clean' : ''}${scrolls ? ' scrolls' : ''}${ended ? ' ended' : ''}`} style={cardBack(game) as CSSProperties}>
      {game.categories.includes('cards') && <BackSign id={game.id} />}
      <GameBar game={game} turn={turn} playing={playing} ended={ended} onReset={reset?.run} onExit={() => setConfirmExit(true)} onRules={() => setShowRules(true)} onCrew={crewButton ? () => setShowCrew(true) : undefined} options={bar.options} undo={bar.undo} />

      <CrewContext.Provider value={table.current}>
        <TurnContext.Provider value={setTurn}>
          <PlayingContext.Provider value={setPlaying}>
            <EndedContext.Provider value={setEnded}>
              <BarContext.Provider value={setBar}>
              <ResetContext.Provider value={setResetFn}>
                <CrewButtonContext.Provider value={setCrewButton}>
                  <GameLoadBoundary onBack={() => navigate(paths.home)}>
                    <Suspense fallback={<GameLoading />}>
                      <Game players={table.current} exit={exit} />
                    </Suspense>
                  </GameLoadBoundary>
                </CrewButtonContext.Provider>
              </ResetContext.Provider>
              </BarContext.Provider>
            </EndedContext.Provider>
          </PlayingContext.Provider>
        </TurnContext.Provider>
      </CrewContext.Provider>

      <Sheet open={showRules} onClose={() => setShowRules(false)} title={t('How to play')}>
        <RulesList rules={game.rules} />
      </Sheet>

      <CrewSheet game={game} open={crewOpen} onClose={() => setShowCrew(false)} />

      <Sheet
        open={confirmExit}
        onClose={() => setConfirmExit(false)}
        title={t('Leave the game?')}
        closeLabel={t('Keep playing')}
        action={
          <>
            <BigButton variant="danger" onClick={exit}>
              {t('Quit game')}
            </BigButton>
            <BackToNight />
          </>
        }
      >
        <p className="lead center">{t('This game won’t be saved.')}</p>
      </Sheet>
    </main>
  );
}
