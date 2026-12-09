import { tx } from '../../i18n';
import type { GameDefinition } from '../types';
import BusDriver from './BusDriver';
import BusDriverOnline from './BusDriverOnline';

const busDriver: GameDefinition = {
  id: 'bus-driver',
  name: tx('Bus Driver'),
  emoji: '🚌',
  tagline: tx('Guess your cards. Pray you don’t drive the bus.'),
  color: 'var(--c-yellow)',
  categories: ['cards', 'pregame', 'party'],
  minPlayers: 2,
  intensity: 3,
  explains: true,
  rules: [
    tx('Pick a dealer. Play starts left of them, the dealer goes last.'),
    tx('Each round, everyone answers one question about the next card, then keeps that card.'),
    tx('Round 1 · Red or black?'),
    tx('Round 2 · Higher or lower than your first card? Same value: drink double.'),
    tx('Round 3 · Inside or outside your first two cards? Hitting one of their values: drink double.'),
    tx('Round 4 · Will the suit be one you already have?'),
    tx('Risky mode adds Round 5 · Guess the exact suit.'),
    tx('Right: give out as many sips as the round number. Wrong: drink them yourself.'),
    tx('Part 2 · The rest of the deck becomes a pyramid (5-4-3-2-1 by default), flipped from the bottom row up.'),
    tx('Hold the same value as the flipped card? Lay it down and give out that row’s sips: 1-2-3-4-5, Tipsy ×2 (1-2-4-8-16) or Tipsy +2 (2-4-6-8-10). Two matching cards = give out twice.'),
    tx('Whoever has the most cards left at the end drives the bus. A tie goes to a tiebreaker: everyone gets a new card, the deck is flipped, and whoever’s value shows up last drives.'),
    tx('Part 3 · The bus ride, three roads to pick from:'),
    tx('Classic: all five questions (including Which suit?) on a fresh deck, all in a row.'),
    tx('Diamond 1-2-3-2-1: red or black on the bottom card, then higher or lower row by row. Follow the road: only cards touching the one you picked below.'),
    tx('1-2-1-2-1: single cards red or black, pairs higher or lower (pick one).'),
    tx('Wrong answer: drink the question or row number in sips (same value: double), turned cards get covered, start over at the bottom. The ride ends when every question is right in one go.'),
  ],
  component: BusDriver,
  online: BusDriverOnline,
  phones: tx('Also on every phone'),
};

export default busDriver;
