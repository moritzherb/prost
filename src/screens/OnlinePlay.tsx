import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import BackSign, { cardBack } from '../components/BackSign';
import BigButton from '../components/BigButton';
import CrewSheet, { RoomCrewSheet } from '../components/CrewSheet';
import { CrewContext } from '../components/Finished';
import { useTableDark } from '../lib/useTableDark';
import GameBar, { hasTable, isClean } from '../components/GameBar';
import RulesList from '../components/RulesList';
import Sheet from '../components/Sheet';
import TopBar from '../components/TopBar';
import { GameLoadBoundary, GameLoading } from '../games/lazy';
import type { GameDefinition } from '../games/types';
import { t } from '../i18n';
import { markPlayed } from '../lib/recent';
import { CrewButtonContext, EndedContext, PlayingContext, TurnContext, type CrewButton, type TurnPlayer } from '../lib/turn';
import { usePageScrolls, usePlayingScreen, useStartAtTop } from '../lib/usePlayingScreen';
import { navigate, paths } from '../lib/router';
import { forgetSetups } from '../lib/storage';
import { diceAhead } from '../lib/fx';
import { useWakeLock } from '../lib/wakeLock';
import { useProfile } from '../net/profile';
import { useRoom } from '../net/RoomProvider';
import { useGameSession } from '../progress/useGameSession';
import { useRoomSession } from '../progress/useRoomSession';
import { useApp } from '../state/AppState';

/** Shell for games played with every phone: same escape and rules buttons as offline games. */
export default function OnlinePlay({ game }: { game: GameDefinition }) {
  const room = useRoom();
  const { settings } = useApp();
  const [showRules, setShowRules] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [showCrew, setShowCrew] = useState(false);
  // The crew button: only while the game shows its setup menu (it says so, and whose crew).
  const [crewButton, setCrewButton] = useState<CrewButton>(null);
  // Who's on, named by the game: a bubble in the bar on a clean table.
  const [turn, setTurn] = useState<TurnPlayer | null>(null);
  // Whether the game is past its setup screen (a game that doesn't say: always).
  const [said, setPlaying] = useState<boolean | null>(null);
  // Whether the game shows its end screen: the next session starts once it's gone.
  const [ended, setEnded] = useState(false);
  const screen = useRef<HTMLElement>(null);
  const playing = usePlayingScreen(screen, said);
  const scrolls = usePageScrolls(screen);
  useStartAtTop(!!crewButton, ended);
  useTableDark(!!game && hasTable(game.id));
  useWakeLock();
  useEffect(diceAhead, []);
  // Quitting forgets the rules and modes picked: the next game starts classic.
  useEffect(() => forgetSetups, []);
  // Everyone in the room: a game played to its end counts for them on this phone too.
  const self = useProfile().profile.clientId;
  const crew = useMemo(
    () => room.members.map((m) => ({ id: m.id, personId: m.id === room.myId ? self : m.id, name: m.name, avatar: m.avatar, color: m.color })),
    [room.members, room.myId, self],
  );

  const Game = game.online;
  const inRoom = room.status === 'open' || room.status === 'reconnecting' || room.status === 'connecting';
  const isHost = room.role === 'host';
  useEffect(() => {
    if (Game && inRoom) markPlayed(game.id);
  }, [Game, inRoom, game.id]);
  useRoomSession(game.id);
  // The host's setup menu (whoever joins during it still gets a seat) and the end screen aren't the game.
  useGameSession(game.id, !!Game && inRoom && !ended, isHost && crewButton === 'room' ? false : said);

  if (!Game) return null;

  if (!inRoom) {
    return (
      <main className="screen">
        <TopBar onBack={() => navigate(paths.game(game.id))} />
        <div className="connecting">
          <h1 className="bd-title">{t('{game} needs a room', { game: t(game.name) })}</h1>
          <p className="lead">{t('Every player uses their own phone. Open a room, let everyone join, then start the game from there.')}</p>
        </div>
        <div className="sticky-action">
          <BigButton size="xl" onClick={() => navigate(paths.room)}>
            {t('Open Play together')}
          </BigButton>
        </div>
      </main>
    );
  }

  return (
    <main ref={screen} className={`screen play-screen${hasTable(game.id) ? ' tabled' : ''}${isClean(game, settings.clean) ? ' clean' : ''}${scrolls ? ' scrolls' : ''}`} style={cardBack(game) as CSSProperties}>
      {game.categories.includes('cards') && <BackSign id={game.id} />}
      <GameBar game={game} turn={turn} playing={playing} onExit={() => setConfirmExit(true)} onRules={() => setShowRules(true)} onCrew={crewButton ? () => setShowCrew(true) : undefined} />

      {room.status === 'reconnecting' && <p className="notice">{t('Connection lost. Reconnecting…')}</p>}

      <CrewContext.Provider value={crew}>
        <TurnContext.Provider value={setTurn}>
          <PlayingContext.Provider value={setPlaying}>
            <CrewButtonContext.Provider value={setCrewButton}>
              <EndedContext.Provider value={setEnded}>
                <GameLoadBoundary onBack={() => navigate(paths.home)}>
                  <Suspense fallback={<GameLoading />}>
                    <Game />
                  </Suspense>
                </GameLoadBoundary>
              </EndedContext.Provider>
            </CrewButtonContext.Provider>
          </PlayingContext.Provider>
        </TurnContext.Provider>
      </CrewContext.Provider>

      <Sheet open={showRules} onClose={() => setShowRules(false)} title={t('How to play')}>
        <RulesList rules={game.rules} />
      </Sheet>

      <RoomCrewSheet open={showCrew && crewButton === 'room'} onClose={() => setShowCrew(false)} />
      <CrewSheet game={game} open={showCrew && crewButton === 'crew'} onClose={() => setShowCrew(false)} />

      {/* Host: ends the game for everyone. Everyone else: leaves just this phone, after asking first too.
          Laid out as the quit question of a game on one phone (screens/Play.tsx): a line in the
          middle, the buttons at the foot. */}
      <Sheet
        open={confirmExit}
        onClose={() => setConfirmExit(false)}
        title={isHost ? t('End the game for everyone?') : t('Leave the game?')}
        closeLabel={t('Keep playing')}
        action={
          isHost ? (
            <BigButton
              variant="danger"
              onClick={() => {
                room.endGame();
                navigate(paths.room);
              }}
            >
              {t('End game')}
            </BigButton>
          ) : (
            <>
              <BigButton variant="danger" onClick={() => navigate(paths.home)}>
                {t('Leave game')}
              </BigButton>
              <BigButton variant="glass" onClick={() => navigate(paths.room)}>
                {t('Back to Lobby')}
              </BigButton>
            </>
          )
        }
      >
        <p className="lead center">{isHost ? t('Every phone goes back to the room.') : t('The others keep playing. You can come back any time under Play together.')}</p>
      </Sheet>
    </main>
  );
}
