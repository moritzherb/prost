import type { FeatureId } from '../../premium/catalog';
import type { Field } from './fields';
import { PAWNS, type PawnDef } from './pawns';

/*
 * Party's Premium extras (master spec 6.18) besides boards of your own (boards.ts): the pawn
 * collection, and game settings: how long a game is, which dice, how the finish is won, and a 6
 * rolling again. Free: the twenty classic pawns, the classic game. Premium: Gold, Disco and the ten
 * figures (twelve pawns).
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

/** How far a roll goes: one die, two dice added up, or the small die (it shows 1–3 itself). */
export const stepsFor = (dice: DiceKind, rolls: number[]) => (dice === 'two' ? rolls[0] + rolls[1] : dice === 'small' ? Math.min(3, rolls[0]) : rolls[0]);

/** The small die's roll: 1, 2 or 3, shown as such on the die. */
export const smallDie = (rand = Math.random) => 1 + Math.floor(rand() * 3);

/** The die's top face, the one that rolls again with that setting: 6, or 3 on the small die. */
export const topFace = (dice: DiceKind) => (dice === 'small' ? 3 : 6);

/** Where the pawns start: the start, or a third of the way in for a short game (never on a bridge). */
export function startField(fields: Field[], length: GameLength) {
  if (length === 'full') return 0;
  let at = Math.floor((fields.length - 1) / 3);
  while (at > 0 && fields[at].kind === 'bridge') at--;
  return at;
}

/** The classic pawns are everyone's; Gold, Disco and the figures are the Premium collection. */
export const allowedPawn = (p: PawnDef, unlocked: (id: FeatureId) => boolean) => p.look === 'classic' || unlocked('party.pawns');

/**
 * Pawns as they may be played: an allowed pick stays; any other becomes the next free one still
 * unused. When the free ones run out (a crew bigger than the classic colours), any unused pawn is
 * given rather than a repeat: everyone can tell their pawn apart, Premium or not.
 */
export function freePawns(pawns: Record<string, PawnDef>, ok: (p: PawnDef) => boolean): Record<string, PawnDef> {
  const used = new Set<string>();
  const out: Record<string, PawnDef> = {};
  for (const [id, p] of Object.entries(pawns)) {
    if (ok(p) && !used.has(p.id)) {
      out[id] = p;
      used.add(p.id);
    }
  }
  for (const id of Object.keys(pawns)) {
    if (out[id]) continue;
    const swap = PAWNS.find((q) => ok(q) && !used.has(q.id)) ?? PAWNS.find((q) => !used.has(q.id)) ?? PAWNS[0];
    out[id] = swap;
    used.add(swap.id);
  }
  // In the crew's own order.
  return Object.fromEntries(Object.keys(pawns).map((id) => [id, out[id]]));
}
