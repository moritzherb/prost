import { describe, expect, it } from 'vitest';
import type { Card } from '../../lib/cards';
import type { Player } from '../../state/AppState';
import { dropSeat, guestMove, layCard, leftRoom, rebaseLay, resumeOf, revealNext, startPyrOnline, type BusShared, type PyrOnline, type RideOnline, type RideRun } from './online-logic';
import { answerRide, startRide } from './ride';
import { answerBoard, startBoard, type BoardState } from './board';
import type { Guess } from './logic';

const c = (value: number, suit: Card['suit'] = 'hearts'): Card => ({ value, suit }) as Card;
const p = (id: string): Player => ({ id, name: id, avatar: '🙂', color: '#fff' });
const main = { seats: [{ player: p('host'), hand: [c(5), c(9)] }, { player: p('ana'), hand: [c(5, 'spades'), c(2)] }, { player: p('ben'), hand: [c(7)] }], driver: null as Player | null };
// The pyramid's cards, bottom row first: a 5, a 9, then the rest.
const deck = [c(5, 'clubs'), c(9, 'clubs'), c(3), c(4), c(6), c(8), c(10), c(11), c(12), c(13), c(14), c(2, 'clubs'), c(3, 'clubs'), c(4, 'clubs'), c(6, 'clubs')];
const pyr = () => startPyrOnline(main.seats.map((x) => x.hand), deck, 5, 'normal');
const shared = (g: PyrOnline | null, extra: Partial<BusShared> = {}): BusShared => ({ main, pyr: g, ride: null, ...extra });

describe('the pyramid on several phones', () => {
  it('turns one card per tap of the host: a second tap on the same card does nothing', () => {
    const g = pyr();
    const one = revealNext(g, 0)!;
    expect(one.flips).toBe(1);
    expect(revealNext(one, 0)).toBeNull();
    expect(revealNext(one, 1)!.flips).toBe(2);
  });

  it('lets a player lay only a card of the same value, on the card turned last', () => {
    const g = pyr();
    // Nothing turned yet: nothing to lay on.
    expect(layCard(g, 0, 0)).toBeNull();
    const one = revealNext(g, 0)!; // a 5, bottom row: 1 sip
    expect(layCard(one, 0, 1)).toBeNull(); // the 9
    const laid = layCard(one, 0, 0)!;
    expect(laid.hands[0]).toEqual([c(9)]);
    expect(laid.laid[0][0]).toEqual([c(5)]);
    expect(laid.gave).toEqual([1, 0, 0]);
    // Ana has a 5 too: both may lay on the same card.
    expect(layCard(laid, 1, 0)!.laid[0][1]).toEqual([c(5, 'spades')]);
    // The next card turned: the 5 can't be laid any more.
    const two = revealNext(layCard(one, 1, 0)!, 1)!;
    expect(layCard(two, 0, 0)).toBeNull();
    expect(layCard(two, 0, 1)!.hands[0]).toEqual([c(5)]);
  });

  it('stops every move once the host has shown who drives', () => {
    const one = { ...revealNext(pyr(), 0)!, over: true };
    expect(layCard(one, 0, 0)).toBeNull();
    expect(revealNext(one, 1)).toBeNull();
  });
});

describe('the host checks every guest move', () => {
  const turned = revealNext(pyr(), 0)!;

  it('takes a player laying their own matching card', () => {
    expect(guestMove(shared(turned), shared(layCard(turned, 1, 0)), 'ana')).toBe(true);
  });

  it('refuses a card laid for someone else, a wrong card, two cards at once or a card the host turned', () => {
    expect(guestMove(shared(turned), shared(layCard(turned, 0, 0)), 'ana')).toBe(false);
    expect(guestMove(shared(turned), shared({ ...turned, hands: [turned.hands[0], [c(2)], turned.hands[2]] }), 'ana')).toBe(false);
    const both = layCard(layCard(turned, 1, 0)!, 0, 0);
    expect(guestMove(shared(turned), shared(both), 'ana')).toBe(false);
    expect(guestMove(shared(turned), shared(revealNext(turned, 1)), 'ana')).toBe(false);
  });

  it('refuses moves from a phone that has no seat (joined later, watching)', () => {
    expect(guestMove(shared(turned), shared(layCard(turned, 1, 0)), 'late')).toBe(false);
  });

  it('refuses any change to part 1: only the host answers there', () => {
    const changed = { ...main, seats: main.seats.map((x, i) => (i === 1 ? { ...x, hand: [] } : x)) };
    expect(guestMove(shared(null), { main: changed, pyr: null, ride: null }, 'ana')).toBe(false);
    expect(guestMove({ main: null, pyr: null, ride: null }, shared(null), 'ana')).toBe(false);
  });

  it('lets only the driver tell how the ride goes, and not change the road or a finished ride', () => {
    const drove = { ...main, driver: p('ben') };
    const ride = { drive: { road: 'classic' as const, length: 'classic' as const }, day: null, progress: null, stats: null };
    const cur: BusShared = { main: drove, pyr: null, ride };
    const step = { ...ride, progress: { at: 1, total: 5, attempt: 1, drunk: 0, cards: [c(4)], outcome: 'correct' as const } };
    expect(guestMove(cur, { ...cur, ride: step }, 'ben')).toBe(true);
    expect(guestMove(cur, { ...cur, ride: step }, 'ana')).toBe(false);
    expect(guestMove(cur, { ...cur, ride: { ...step, drive: { road: 'diamond', length: 'classic' } } }, 'ben')).toBe(false);
    // A driver on an older app keeps no ride in the room, so its end is taken as sent (a newer
    // phone's needs a ride that is done, see "the driver's ride is kept by the room" below).
    const done = { ...ride, stats: { attempt: 2, drunk: 3, drawn: 9 } };
    expect(guestMove(cur, { ...cur, ride: done }, 'ben')).toBe(true);
    expect(guestMove({ ...cur, ride: done }, { ...cur, ride: { ...done, stats: { attempt: 1, drunk: 0, drawn: 5 } } }, 'ben')).toBe(false);
  });
});

describe('the driver’s ride is kept by the room', () => {
  const drove = { ...main, driver: p('ben') };
  const classic = { road: 'classic' as const, length: 'short' as const };
  // A known deck: red 5, then a 9 (higher), then a 9 (inside 5..9? no: same value).
  const rideDeck = [c(5), c(9, 'spades'), c(9, 'clubs'), c(2), c(3), c(4), c(6), c(7), c(8), c(10), c(11)];
  const at = (run: RideRun | null, stats: RideOnline['stats'] = null): BusShared => ({
    main: drove,
    pyr: null,
    ride: { drive: classic, day: null, progress: null, run, stats },
  });
  type Classic = Extract<RideRun, { kind: 'classic' }>;
  const start: Classic = { kind: 'classic', s: startRide(rideDeck), decks: 0 };
  const step = (run: Classic, guess: Guess): Classic => ({ ...run, s: answerRide(run.s, guess, 3).state });
  // Driving through the host's check, the way the room keeps it (a JSON copy, as sent and saved).
  const drive = (from: BusShared, run: RideRun) => {
    const next = { ...from, ride: { ...from.ride!, run } };
    expect(guestMove(from, next, 'ben')).toBe(true);
    return JSON.parse(JSON.stringify(next)) as BusShared;
  };

  it('carries a reloaded phone on from the same cards instead of a new ride (the old bug)', () => {
    let room = drive(at(null), start);
    const one = step(start, { q: 'color', color: 'red' });
    room = drive(room, one);
    const two = step(one, { q: 'higher-lower', dir: 'higher' });
    room = drive(room, two);
    // The driver's phone reloads: what it gets from the host is the ride so far, not a fresh one.
    const back = resumeOf(room.ride) as Classic;
    expect(back).toEqual(two);
    expect(back.s.streak).toEqual([c(5), c(9, 'spades')]);
    expect(back.s.drawn).toBe(2);
    // And the next card is the one that was next before the reload.
    expect(answerRide(back.s, { q: 'inside-outside', where: 'inside' }, 3).card).toEqual(c(9, 'clubs'));
  });

  it('starts a ride when none was kept, and a finished ride is never picked up again', () => {
    expect(resumeOf(null)).toBeNull();
    expect(resumeOf(at(null).ride)).toBeNull();
    const done: RideRun = { kind: 'classic', s: { ...start.s, done: true, drawn: 3 }, decks: 0 };
    expect(resumeOf(at(done, { attempt: 1, drunk: 0, drawn: 3 }).ride)).toBeNull();
    expect(resumeOf(at(done).ride)).toEqual(done);
  });

  it('takes each answer once: the same state again changes nothing, an older one is refused', () => {
    const room = drive(at(null), start);
    const one = step(start, { q: 'color', color: 'red' });
    const after = drive(room, one);
    // Sent twice (a resend after a reconnect): the same state, nothing new.
    expect(guestMove(after, { ...after, ride: { ...after.ride!, run: one } }, 'ben')).toBe(true);
    expect(resumeOf(after.ride)!.s.drawn).toBe(1);
    // A late message from before that answer can't take the ride back.
    expect(guestMove(after, { ...after, ride: { ...after.ride!, run: start } }, 'ben')).toBe(false);
    expect(guestMove(after, { ...after, ride: { ...after.ride!, run: null } }, 'ben')).toBe(false);
  });

  it('refuses a ride the cards don’t allow: other cards, a miss turned into a hit, sips undone, two answers at once', () => {
    const room = drive(at(null), start);
    const one = step(start, { q: 'color', color: 'red' });
    const after = drive(room, one);
    const send = (run: RideRun) => guestMove(after, { ...after, ride: { ...after.ride!, run } }, 'ben');
    // Another deck after the first card.
    expect(send({ ...one, s: { ...one.s, deck: [...one.s.deck].reverse() } })).toBe(false);
    // Black was wrong: the 5 of hearts is red. A miss can't be sent as a hit.
    const miss = step(start, { q: 'color', color: 'black' });
    expect(send(miss)).toBe(false);
    expect(guestMove(room, { ...room, ride: { ...room.ride!, run: miss } }, 'ben')).toBe(true);
    expect(guestMove(room, { ...room, ride: { ...room.ride!, run: { ...miss, s: { ...miss.s, drunk: 0 } } } }, 'ben')).toBe(false);
    // Two answers in one message.
    const two = step(one, { q: 'higher-lower', dir: 'higher' });
    expect(guestMove(room, { ...room, ride: { ...room.ride!, run: two } }, 'ben')).toBe(false);
    // Someone else can't drive it.
    expect(guestMove(room, { ...room, ride: { ...room.ride!, run: one } }, 'ana')).toBe(false);
  });

  it('only lets a ride that is done arrive, with its own numbers', () => {
    const clean: Classic = { kind: 'classic', s: startRide([c(5), c(9, 'spades'), c(7, 'clubs'), c(2), c(3)]), decks: 0 };
    let room = drive(at(null), clean);
    let run = clean;
    const arrive = (stats: RideOnline['stats']) => guestMove(room, { ...room, ride: { ...room.ride!, stats } }, 'ben');
    room = drive(room, (run = step(run, { q: 'color', color: 'red' })));
    room = drive(room, (run = step(run, { q: 'higher-lower', dir: 'higher' })));
    // Not there yet.
    expect(arrive({ attempt: 1, drunk: 0, drawn: 2 })).toBe(false);
    room = drive(room, (run = step(run, { q: 'inside-outside', where: 'inside' })));
    expect(run.s.done).toBe(true);
    expect(arrive({ attempt: 1, drunk: 0, drawn: 1 })).toBe(false);
    expect(arrive({ attempt: 1, drunk: 0, drawn: 3 })).toBe(true);
    // Nothing more once the ride is done.
    expect(guestMove(room, { ...room, ride: { ...room.ride!, run: step(run, { q: 'color', color: 'red' }) } }, 'ben')).toBe(false);
  });

  it('keeps a board ride too, one card at a time on the road', () => {
    const board: RideRun = { kind: 'board', s: startBoard('diamond', [c(5), c(9, 'spades'), c(2), c(3), c(4), c(6), c(7), c(8), c(10), c(11), c(12), c(13)], 'short') };
    const roomB: BusShared = { main: drove, pyr: null, ride: { drive: { road: 'diamond', length: 'short' }, day: null, progress: null, run: null, stats: null } };
    const kept = drive(roomB, board);
    const one: RideRun = { kind: 'board', s: answerBoard(board.s as BoardState, 0, { q: 'color', color: 'red' })!.state };
    const after = drive(kept, one);
    expect(resumeOf(after.ride)).toEqual(one);
    // A pick off the road (the board ride allows slots 0 and 1 in row 2) or a skipped row is refused.
    const skipped: RideRun = { kind: 'board', s: { ...(one.s as BoardState), path: [0, 0, 0], drawn: 2 } };
    expect(guestMove(after, { ...after, ride: { ...after.ride!, run: skipped } }, 'ben')).toBe(false);
    // A classic ride sent on a board road is refused.
    expect(guestMove(kept, { ...kept, ride: { ...kept.ride!, run: start } }, 'ben')).toBe(false);
  });
});

describe('a player who leaves the room leaves the game', () => {
  const seats = [p('host'), p('ana'), p('ben'), p('cem')].map((player, i) => ({ player, hand: [c(i + 2)] }));
  const part1 = (over: Partial<ReturnType<typeof base>> = {}) => ({ ...base(), ...over });
  const base = () => ({ seats, driver: null as Player | null, stage: 'turn', round: 1, turn: 2, reveal: null as unknown, tied: [] as Player[], risky: false });
  const room = (m: ReturnType<typeof base>, g: PyrOnline | null = null): BusShared<ReturnType<typeof base>> => ({ main: m, pyr: g, ride: null });

  it('keeps everything as it is for someone who has no seat (joined later, or only watching)', () => {
    const s = room(part1());
    expect(dropSeat(s, 'late')).toBe(s);
  });

  it('part 1: the seat goes, and whose turn it is stays right', () => {
    // Ana sat before Ben, whose turn it is: still Ben's.
    const a = dropSeat(room(part1()), 'ana').main!;
    expect(a.seats.map((x) => x.player.id)).toEqual(['host', 'ben', 'cem']);
    expect(a.seats[a.turn].player.id).toBe('ben');
    // Ben leaves on his own turn, card already shown: Cem is on, the card that was Ben's is gone.
    const b = dropSeat(room(part1({ reveal: { card: c(9) } })), 'ben').main!;
    expect(b.seats[b.turn].player.id).toBe('cem');
    expect(b.reveal).toBeNull();
    // Cem after Ben: Ben's turn stays Ben's.
    expect(dropSeat(room(part1()), 'cem').main!.turn).toBe(2);
  });

  it('part 1: the last player of a round leaving starts the next round, or ends part 1', () => {
    const next = dropSeat(room(part1({ turn: 3 })), 'cem').main!;
    expect([next.round, next.turn, next.stage]).toEqual([2, 0, 'turn']);
    const end = dropSeat(room(part1({ turn: 3, round: 3 })), 'cem').main!;
    expect([end.round, end.stage]).toEqual([3, 'done']);
    const risky = dropSeat(room(part1({ turn: 3, round: 3, risky: true })), 'cem').main!;
    expect([risky.round, risky.stage]).toEqual([4, 'turn']);
  });

  it('the pyramid: their hand, what they laid and gave go with them, everyone else keeps theirs', () => {
    const g = startPyrOnline(seats.map((x) => x.hand), deck, 5, 'normal');
    const turned = revealNext(g, 0)!;
    const s = dropSeat(room(part1({ stage: 'pyramid' }), turned), 'ana');
    expect(s.pyr!.hands).toEqual([[c(2)], [c(4)], [c(5)]]);
    expect(s.pyr!.gave).toHaveLength(3);
    expect(s.pyr!.laid[0]).toHaveLength(3);
    expect(s.main!.seats.map((x) => x.player.id)).toEqual(['host', 'ben', 'cem']);
    // Moves still go by seat: Cem's 5 lands in Cem's hand.
    expect(layCard(s.pyr!, 2, 0)!.hands[2]).toEqual([]);
  });

  it('a tiebreaker down to one player: that one drives', () => {
    const s = dropSeat(room(part1({ stage: 'tiebreak', tied: [p('ana'), p('ben')] })), 'ana').main!;
    expect([s.stage, s.driver?.id, s.tied]).toEqual(['driver', 'ben', []]);
    const three = dropSeat(room(part1({ stage: 'tiebreak', tied: [p('ana'), p('ben'), p('cem')] })), 'ana').main!;
    expect([three.stage, three.tied.map((x) => x.id)]).toEqual(['tiebreak', ['ben', 'cem']]);
  });

  it('a driver who left keeps the ride (the host can end it)', () => {
    const s = dropSeat(room(part1({ stage: 'driver', driver: p('ben') })), 'ben').main!;
    expect([s.stage, s.driver?.id]).toEqual(['driver', 'ben']);
    expect(s.seats).toHaveLength(3);
  });
});

describe('the host tells leaving apart from being offline', () => {
  const m = (id: string, online = true) => ({ id, online });

  it('someone who left the room (or was removed) is gone; an offline phone is not', () => {
    const seen = new Set(['host', 'ana', 'ben']);
    // Ana's phone is locked or reloading: still listed, offline.
    expect(leftRoom(seen, [m('host'), m('ana', false), m('ben')], 'host')!.gone).toEqual([]);
    // Ben tapped "Leave room": gone from the list.
    expect(leftRoom(seen, [m('host'), m('ana', false)], 'host')!.gone).toEqual(['ben']);
  });

  it('after the host reloads, players coming back one by one are not taken for gone', () => {
    // The host's screen opens with only itself in the room; the others reconnect after.
    let seen = new Set<string>();
    let left = leftRoom(seen, [m('host')], 'host')!;
    expect(left.gone).toEqual([]);
    seen = left.here;
    left = leftRoom(seen, [m('host'), m('ana')], 'host')!;
    expect(left.gone).toEqual([]);
    // A list without the host (the room closing or not open yet) says nothing about anyone.
    expect(leftRoom(left.here, [], 'host')).toBeNull();
  });

  it('a player who comes back after leaving is a new arrival, never counted twice', () => {
    const one = leftRoom(new Set(['host', 'ana']), [m('host')], 'host')!;
    expect(one.gone).toEqual(['ana']);
    const back = leftRoom(one.here, [m('host'), m('ana')], 'host')!;
    expect(back.gone).toEqual([]);
    expect([...back.here]).toEqual(['host', 'ana']);
  });
});

describe('two cards laid at the same moment (rooms)', () => {
  it('the later one is laid on the state the first made, not lost', () => {
    const base = shared(revealNext(pyr(), 0)!); // a 5 turned
    const cur = shared(layCard(base.pyr!, 0, 0)!); // the host laid its 5 first
    const late = shared(layCard(base.pyr!, 1, 0)!); // ana's 5, made from base
    const now = rebaseLay(cur, base, late, 'ana')!;
    expect(now.pyr!.laid[0][0]).toEqual([c(5)]);
    expect(now.pyr!.laid[0][1]).toEqual([c(5, 'spades')]);
    expect(guestMove(cur, now, 'ana')).toBe(true);
  });
  it('not on a card turned since', () => {
    const base = shared(revealNext(pyr(), 0)!);
    const cur = shared(revealNext(base.pyr!, 1)!);
    expect(rebaseLay(cur, base, shared(layCard(base.pyr!, 1, 0)!), 'ana')).toBeNull();
  });
});
