// Shared by the private-hand room games (King's Corner, Elevens, 21, Gin; see net/hosted.ts).
import type { Card } from '../../lib/cards';

export interface Seat {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

/** Seats from room members, in the order picked; anything else a member carries stays out. */
export const toSeats = (members: { id: string; name: string; avatar: string; color: string }[]): Seat[] =>
  members.map(({ id, name, avatar, color }) => ({ id, name, avatar, color }));

export const sameCard = (a: Card, b: Card) => a.value === b.value && a.suit === b.suit;

/** The hand without that card, or null when the card isn't in it. */
export function without(hand: Card[], c: Card): Card[] | null {
  const i = hand.findIndex((x) => sameCard(x, c));
  return i < 0 ? null : [...hand.slice(0, i), ...hand.slice(i + 1)];
}

/** Is this a real card (a guest's action comes from another phone and is checked)? */
export const isCard = (c: unknown): c is Card =>
  typeof c === 'object' && c !== null && Number.isInteger((c as Card).value) && (c as Card).value >= 2 && (c as Card).value <= 14 && ['hearts', 'diamonds', 'spades', 'clubs'].includes((c as Card).suit);

/** The seat index of a phone, or -1 for a phone that only watches. */
export const seatOf = (seats: Seat[], id: string) => seats.findIndex((s) => s.id === id);

/** An Ace counted as 1 (games where the Ace is low). */
export const low = (c: Card) => (c.value === 14 ? 1 : c.value);
