import { describe, expect, it } from 'vitest';
import { newDeck, type Card } from '../../lib/cards';
import { call, canMove, canPlay, newGame, play, skip, teamScores, winners, type Game, type ViererRules } from './logic';
import { allowedVierer, CLASSIC_VIERER, cleanVierer } from './premium';

/** Plays the first card that may be played until `stop` says so (or 3000 moves). */
function autoplay(g: Game, stop: (g: Game) => boolean) {
  for (let n = 0; n < 3000 && !stop(g); n++) {
    if (g.phase === 'call') g = call(g, g.caller, (['queens', 'king', 'tricks'] as const).find((k) => !g.played.includes(k))!);
    else if (g.phase === 'jacks' && !canMove(g, g.turn)) g = skip(g, g.turn);
    else g = play(g, g.turn, g.hands[g.turn].find((x) => canPlay(g, g.turn, x))!);
  }
  return g;
}
const rules = (r: Partial<ViererRules>): ViererRules => ({ ...CLASSIC_VIERER, ...r });

describe('4er Premium', () => {
  it('a round sequence of your own: repeats, any order, each with a fresh deal; then the game is over', () => {
    let g = newGame(0, newDeck(), rules({ flow: ['king', 'king', 'jacks', 'queens'] }));
    expect(g.phase).toBe('tricks');
    expect(g.round).toBe('king');
    const deal1 = g.deal;
    g = autoplay(g, (x) => x.step === 1);
    expect(g.round).toBe('king');
    expect(g.deal).toBe(deal1 + 1);
    g = autoplay(g, (x) => x.step === 2);
    expect(g.phase).toBe('jacks');
    g = autoplay(g, (x) => x.step === 3);
    expect(g.round).toBe('queens');
    g = autoplay(g, (x) => x.phase === 'over');
    expect(g.phase).toBe('over');
    expect(g.played).toEqual(['king', 'king', 'jacks', 'queens']);
  });

  it('points of your own apply to each round of that kind', () => {
    const g = autoplay(newGame(0, newDeck(), rules({ flow: ['king'], points: { ...CLASSIC_VIERER.points, king: 80 } })), (x) => x.phase === 'over');
    expect(g.scores.reduce((a, b) => a + b, 0)).toBe(80);
  });

  it('hardcore: every trick is played, and the last trick costs 20', () => {
    const g = autoplay(newGame(0, newDeck(), rules({ set: 'hardcore', flow: ['king'] })), (x) => x.phase === 'over');
    expect(g.scores.reduce((a, b) => a + b, 0)).toBe(50 + 20);
  });

  it('hardcore: the last trick taken says what it cost, the 20 included', () => {
    let g = newGame(0, newDeck(), rules({ set: 'hardcore', flow: ['tricks', 'king'] }));
    g = autoplay(g, (x) => x.step === 1);
    expect(g.lastTrick?.pts).toBe(5 + 20);
    const first = autoplay(newGame(0, newDeck(), rules({ flow: ['tricks', 'king'] })), (x) => !!x.lastTrick);
    expect(first.lastTrick?.pts).toBe(5);
  });

  it('strategic: sitting a turn out in the Jacks round costs 5', () => {
    const g = newGame(0, newDeck(), rules({ set: 'strategic', flow: ['jacks'] }));
    const stuck = { ...g, hands: g.hands.map((h, i) => (i === g.turn ? [{ value: 2, suit: 'hearts' } as Card] : h)) };
    const after = skip(stuck, stuck.turn);
    expect(after.roundPoints[stuck.turn]).toBe(5);
  });

  it('teams: seats 0 and 2 against 1 and 3, the lower team total wins', () => {
    const g = { ...newGame(0, newDeck(), rules({ teams: true })), scores: [10, 50, 30, 0] };
    expect(teamScores(g)).toEqual([40, 50]);
    expect(winners(g)).toEqual([0, 2]);
  });

  it('only real values; without Premium the classic game', () => {
    expect(cleanVierer({ points: { queen: 999 }, set: 'x', flow: ['nope'], teams: 'y' })).toEqual({ ...CLASSIC_VIERER, points: { ...CLASSIC_VIERER.points, queen: 50 } });
    expect(cleanVierer({ flow: Array(20).fill('king') }).flow).toHaveLength(12);
    const r = rules({ set: 'hardcore', flow: ['jacks'], teams: true, points: { ...CLASSIC_VIERER.points, trick: 10 } });
    expect(allowedVierer(r, () => false)).toEqual(CLASSIC_VIERER);
    expect(allowedVierer(r, (id) => id === 'vierer.teams')).toEqual({ ...CLASSIC_VIERER, teams: true });
    expect(allowedVierer(r, () => true)).toEqual(r);
  });
});
