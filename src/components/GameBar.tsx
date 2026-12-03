import type { CSSProperties } from 'react';
import type { GameDefinition } from '../games/types';
import { t } from '../i18n';
import type { BarButton, TurnPlayer } from '../lib/turn';
import Avatar from './Avatar';
import { HelpIcon, OptionsIcon, PeopleIcon, ResetIcon, UndoIcon } from './Icons';
import TopBar, { RoundButton } from './TopBar';

/** Whether a game shows with a clean table: always, never, or as the players' switch says. */
/** Games with a table of their own look (a picked table covers the whole screen); the rest keep their own ground. */
const OWN_GROUND = ['bus-driver', 'mega-ttt', 'number-flip', 'party', 'horse-race'];
export const hasTable = (id: string) => !OWN_GROUND.includes(id);

/** Only a game that is clean by its own nature (the old "Clean table" button is gone for good). */
export const isClean = (game: GameDefinition, _setting?: boolean | undefined) => game.table === 'clean';

/**
 * The bar over every game: quit on the left, the game's name, the rules and the clean-table switch.
 * The name looks and sits the same in every game, clean table or not. Who's on (in a game that
 * names them) is a small face beside the quit button on a clean table, clear of the name. With a clean table the
 * switch back stands where the rules were; a game that's always clean has the rules there; on a
 * setup screen (nothing a clean table would change) there's no switch.
 */
export default function GameBar({
  game,
  turn,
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
  const clean = isClean(game);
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

  return (
    <TopBar
      className="game-bar"
      title={t(game.name)}
      left={
        <>
          {!ended && optionsBtn}
          {/* Without a clean table the game names who's on itself. */}
          {clean && turn && (
            <span key={turn.name} className="turn-chip" style={{ '--chip': turn.color } as CSSProperties} role="status" aria-label={t('{name}’s turn', { name: turn.name })}>
              <Avatar name={turn.name} color={turn.color} photo={turn.photo} />
            </span>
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
            {rules}
          </>
        ) : (
          <>
            {crew}
            {undoBtn}
            {reset}
            {rules}
          </>
        )
      }
    />
  );
}
