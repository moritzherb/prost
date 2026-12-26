import type { CSSProperties } from 'react';
import type { GameDefinition } from '../games/types';
import { t } from '../i18n';
import type { BarButton, TurnPlayer } from '../lib/turn';
import { useApp } from '../state/AppState';
import Avatar from './Avatar';
import { CleanIcon, HelpIcon, OptionsIcon, PeopleIcon, ResetIcon, UncleanIcon, UndoIcon } from './Icons';
import TopBar, { RoundButton } from './TopBar';

/** Whether a game shows with a clean table: always, never, or as the players' switch says. */
/** Games with a table of their own look (a picked table covers the whole screen); the rest keep their own ground. */
const OWN_GROUND = ['bus-driver', 'mega-ttt', 'number-flip', 'party', 'horse-race'];
export const hasTable = (id: string) => !OWN_GROUND.includes(id);

/** The ink of a game's card backs: its own colour, dark enough for the cream die on it. */
export const cardBack = (game: GameDefinition) => ({ '--card-back': game.cardBack ?? `color-mix(in oklab, ${game.color} 62%, #1a0d10)` }) as CSSProperties;

export const isClean = (game: GameDefinition, setting: boolean | undefined) => (game.table ? game.table === 'clean' : !!setting);

/**
 * The bar over every game: quit on the left, the game's name, the rules and the clean-table switch.
 * The name looks the same in every game, clean table or not. Who's on (in a game that names them)
 * is a small face beside the quit button on a clean table, with their name right of it; the game's
 * name then moves aside for it. With a clean table the
 * switch back stands where the rules were; a game that's always clean has the rules there; on a
 * setup screen (nothing a clean table would change) there's no switch.
 */
export default function GameBar({
  game,
  turn,
  playing,
  ended = false,
  onReset,
  onExit,
  onRules,
  onCrew,
  options,
  undo,
}: {
  game: GameDefinition;
  turn: TurnPlayer | null;
  /** Past the setup and round screens: only then does a clean table change anything. */
  playing: boolean;
  /** The end screen: neither the rules nor the clean-table switch. */
  ended?: boolean;
  /** Start over (a game that has it), left of the rules. */
  onReset?: () => void;
  onExit: () => void;
  onRules: () => void;
  /** The crew, to add someone mid-game (one-phone games; a room has its own). */
  onCrew?: () => void;
  /** The game's options, a button next to the quit button. */
  options?: BarButton;
  /** The game's undo, beside the rules. */
  undo?: BarButton;
}) {
  const { settings, updateSettings } = useApp();
  const clean = isClean(game, settings.clean);
  const switchable = !game.table && playing;
  const optionsBtn = options && (
    <RoundButton label={options.label} onClick={options.run}>
      <OptionsIcon />
    </RoundButton>
  );
  const undoBtn = undo && (
    <RoundButton label={undo.label} onClick={undo.run}>
      <UndoIcon />
    </RoundButton>
  );
  const rules = (
    <RoundButton label={t('Rules')} onClick={onRules}>
      <HelpIcon />
    </RoundButton>
  );
  const crew = onCrew && (
    <RoundButton label={t('The crew')} onClick={onCrew}>
      <PeopleIcon />
    </RoundButton>
  );
  const reset = onReset && (
    <RoundButton label={t('Start over')} onClick={onReset}>
      <ResetIcon />
    </RoundButton>
  );

  const toggle = (
    <RoundButton label={clean ? t('Show everything') : t('Clean table')} onClick={() => updateSettings({ clean: !clean })}>
      {clean ? <UncleanIcon /> : <CleanIcon />}
    </RoundButton>
  );

  return (
    <TopBar
      className={`game-bar${clean && turn ? ' has-turn' : ''}`}
      title={t(game.name)}
      left={
        <>
          {!ended && optionsBtn}
          {/* Without a clean table the game names who's on itself. */}
          {clean && turn && (
            <>
              <span key={turn.name} className="turn-chip" style={{ '--chip': turn.color } as CSSProperties} role="status" aria-label={t('{name}’s turn', { name: turn.name })}>
                <Avatar name={turn.name} color={turn.color} photo={turn.photo} />
              </span>
              {/* The chip already says it to a screen reader. */}
              <span key={`${turn.name}-name`} className="turn-name" aria-hidden>
                {turn.name}
              </span>
            </>
          )}
        </>
      }
      onBack={onExit}
      icon="close"
      right={
        ended ? (
          crew
        ) : clean ? (
          <>
            {crew}
            {undoBtn}
            {reset}
            {switchable ? toggle : rules}
          </>
        ) : (
          <>
            {crew}
            {switchable && toggle}
            {undoBtn}
            {reset}
            {rules}
          </>
        )
      }
    />
  );
}
