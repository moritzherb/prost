import type { FeatureId } from '../../premium/catalog';
import type { Field } from './fields';
import type { PawnDef } from './pawns';

/*
 * Party's Premium extras (master spec 6.18) besides boards of your own (boards.ts): the pawn
 * collection, and game settings: how long a game is, which dice, how the finish is won, and a 6
 * rolling again. Free: the ten classic pawns, the classic game.
 */

export type GameLength = 'full' | 'short';
export type DiceKind = 'one' | 'two' | 'small';
/** Win by landing on the finish exactly (as always), or by reaching or passing it. */
export type FinishRule = 'exact' | 'pass';

export interface PartySettings {
  length: GameLength;
  dice: DiceKind;
  finish: FinishRule;
  sixAgain: boolean;
}

export const DEFAULT_SETTINGS: PartySettings = { length: 'full', dice: 'one', finish: 'exact', sixAgain: false };

/** The settings a user may play: any Premium one without Premium (or damaged) is the classic game's. */
export function cleanSettings(raw: unknown, unlocked: (id: FeatureId) => boolean): PartySettings {
  const s = raw as Partial<PartySettings> | null;
  if (!s || typeof s !== 'object' || !unlocked('party.settings')) return DEFAULT_SETTINGS;
  return {
    length: s.length === 'short' ? 'short' : 'full',
    dice: s.dice === 'two' || s.dice === 'small' ? s.dice : 'one',
    finish: s.finish === 'pass' ? 'pass' : 'exact',
    sixAgain: s.sixAgain === true,
  };
}

/** How far a roll goes: one die, two dice added up, or a small die (1–3: a 6 is a 3). */
export const stepsFor = (dice: DiceKind, rolls: number[]) => (dice === 'two' ? rolls[0] + rolls[1] : dice === 'small' ? Math.ceil(rolls[0] / 2) : rolls[0]);

/** Where the pawns start: the start, or a third of the way in for a short game (never on a bridge). */
export function startField(fields: Field[], length: GameLength) {
  if (length === 'full') return 0;
  let at = Math.floor((fields.length - 1) / 3);
  while (at > 0 && fields[at].kind === 'bridge') at--;
  return at;
}

/** The classic pawns are everyone's; Gold, Disco and the figures are the Premium collection. */
export const allowedPawn = (p: PawnDef, unlocked: (id: FeatureId) => boolean) => p.look === 'classic' || unlocked('party.pawns');
