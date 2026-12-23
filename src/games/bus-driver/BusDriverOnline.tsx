import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import BigButton from '../../components/BigButton';
import PlayingCard from '../../components/PlayingCard';
import Avatar from '../../components/Avatar';
import { t } from '../../i18n';
import type { Card } from '../../lib/cards';
import { buzz, sfx } from '../../lib/fx';
import { navigate, paths } from '../../lib/router';
import { useShared } from '../../net/shared';
import { canSeal } from '../../net/table';
import { OldApps } from '../../premium/RulesBits';
import type { Player } from '../../state/AppState';
import BusDriver, { freshState, type Seat, type State } from './BusDriver';
import BusRide, { RideRoad, roadName } from './BusRide';
import Boarding from './Boarding';
import { recordDaily } from './daily';
import RideFinish, { type RideStats } from './RideFinish';
import { HandRows, PyramidCards, PyramidResult, PyramidSetup } from './Pyramid';
import { dropSeat, guestMove, hideBus, layCard, rebaseLay, leftRoom, resumeOf, revealNext, same, startPyrOnline, type BusShared, type PyrOnline, type RideOnline, type RideRun } from './online-logic';
import { mostCards, rowOfFlip, rowSips } from './pyramid-logic';
import { useApp } from '../../state/AppState';

type Shared = BusShared<State>;

const sameCard = (a: Card, b: Card) => a.value === b.value && a.suit === b.suit;

/**
 * Bus Driver with everyone on their own phone. Part 1 and the tiebreaker run on the host's phone as
 * on one phone (the others see the same cards); in the pyramid everyone lays their own cards; on the
 * bus the driver drives on their phone while the others watch.
 */
export default function BusDriverOnline() {
  const { state, set, room, isHost, myId } = useShared<Shared>('bd', { main: null, pyr: null, ride: null }, undefined, undefined, guestMove, rebaseLay, hideBus);
  const players: Player[] = useMemo(
    // Only phones with sealed messages: an old app's gets nothing of this game, so it isn't dealt in.
    () => room.members.filter(canSeal).map((m) => ({ id: m.id, name: m.name, avatar: m.avatar, color: m.color, photo: m.photo })),
    [room.members],
  );
  const hostName = room.members.find((m) => m.host)?.name ?? t('the host');
  // Part 1 starts from the host's phone; until then everyone sees the setup (or waits for it).
  const [fresh] = useState<State>(() => freshState(players));
  const main = state.main ?? fresh;
  // A new stage of part 1 drops what belonged to the stage before (the pyramid, the ride).
  const setMain = useCallback(
    (m: State) => set((prev) => ({ main: m, pyr: m.stage === 'pyramid' ? prev.pyr : null, ride: m.stage === 'driver' ? prev.ride : null })),
    [set],
  );
  // Someone who leaves the room (or whom the host removes) leaves the game too. Only players seen in
  // the room since this screen opened count as gone: after the host's own reload the others come
  // back one by one, and a phone that is only offline stays in the list (and keeps its seat).
  const seen = useRef(new Set<string>());
  useEffect(() => {
    if (!isHost) return;
    const left = leftRoom(seen.current, room.members, myId);
    if (!left) return;
    seen.current = left.here;
    if (left.gone.length) set((prev) => left.gone.reduce(dropSeat, prev));
  }, [isHost, room.members, myId, set]);
  const exit = () => {
    room.endGame();
    navigate(paths.room);
  };

  return (
    <BusDriver
      players={players}
      exit={exit}
      online={{
        s: main,
        setS: setMain,
        host: isHost,
        hostName,
        notice: <OldApps members={room.members} />,
        pyramid: (seats, deck, onDone) => (
          <PyramidRoom
            seats={seats}
            deck={deck}
            pyr={state.pyr}
            setPyr={(f) => set((prev) => ({ ...prev, pyr: f(prev.pyr) }))}
            host={isHost}
            hostName={hostName}
            myId={myId}
            onDone={onDone}
          />
        ),
        ride: (driver, restart) => (
          <RideRoom
            driver={driver}
            ride={state.ride}
            setRide={(f) => set((prev) => ({ ...prev, ride: f(prev.ride) }))}
            host={isHost}
            hostName={hostName}
            myId={myId}
            driverOnline={room.members.some((m) => m.id === driver.id && m.online)}
            restart={restart}
            exit={exit}
          />
        ),
      }}
    />
  );
}

/* ---------- Part 2: the pyramid, everyone lays their own cards ---------- */

function PyramidRoom({ seats, deck, pyr, setPyr, host, hostName, myId, onDone }: {
  seats: Seat[];
  deck: Card[];
  pyr: PyrOnline | null;
  setPyr: (f: (p: PyrOnline | null) => PyrOnline | null) => void;
  host: boolean;
  hostName: string;
  myId: string;
  onDone: (losers: Player[]) => void;
}) {
  const known = useApp().knows('bus-driver');
  const seat = seats.findIndex((x) => x.player.id === myId);
  const [picked, setPicked] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ i: number; x0: number; y0: number; dx: number; dy: number } | null>(null);
  // A card laid at the same moment as someone else's comes back from the host: try again a few times.
  const want = useRef<{ flips: number; card: Card; tries: number } | null>(null);

  const flips = pyr?.flips ?? 0;
  useEffect(() => {
    setPicked(null);
    if (flips > 0) sfx.tick();
  }, [flips]);

  const lay = useCallback(
    (card: Card) =>
      setPyr((p) => {
        if (!p || seat < 0) return p;
        const i = p.hands[seat].findIndex((c) => sameCard(c, card));
        return (i >= 0 && layCard(p, seat, i)) || p;
      }),
    [setPyr, seat],
  );

  useEffect(() => {
    const w = want.current;
    if (!w || !pyr) return;
    if (pyr.flips !== w.flips || w.tries >= 3) return void (want.current = null);
    if (pyr.hands[seat]?.some((c) => sameCard(c, w.card))) {
      w.tries++;
      lay(w.card);
    }
  }, [pyr, seat, lay]);

  if (!pyr) {
    if (!host) return <Waiting text={t('Waiting for {name} to lay out the pyramid…', { name: hostName })} />;
    return <PyramidSetup deck={deck} onStart={(rows, sipMode) => setPyr(() => startPyrOnline(seats.map((x) => x.hand), deck, rows, sipMode))} />;
  }

  const total = pyr.cards.length;
  if (pyr.over) {
    return (
      <PyramidResult
        seats={seats}
        game={pyr}
        onContinue={host ? onDone : undefined}
        waiting={mostCards(pyr.hands).length > 1 ? t('Tiebreaker on {name}’s phone…', { name: hostName }) : t('Waiting for {host}…', { host: hostName })}
      />
    );
  }

  const on = flips - 1;
  const top = on >= 0 ? pyr.cards[on] : null;
  const lastLaid = on >= 0 ? pyr.laid[on] : null;
  const sips = on >= 0 ? rowSips(rowOfFlip(on, pyr.rows), pyr.sipMode) : 0;
  const mine = seat >= 0 ? pyr.hands[seat] : [];
  const fits = (c: Card) => !!top && c.value === top.value;
  const layers = lastLaid?.filter((l) => l.length).length ?? 0;
  const bubble = top
    ? { index: on, hit: layers > 0, text: layers ? (layers === 1 ? t('1 player lays down') : t('{n} players lay down', { n: layers })) : t('Same value? Lay it here.') }
    : !known
      ? { index: 0, hit: false, text: host ? t('Flip the first card. Bottom row, left to right.') : t('{name} turns the cards.', { name: hostName }) }
      : null;

  const reveal = () => {
    setPyr((p) => (p && revealNext(p, flips)) || p);
  };
  const layMine = (i: number) => {
    const card = mine[i];
    if (!card || !fits(card)) return;
    want.current = { flips, card, tries: 0 };
    setPicked(null);
    lay(card);
    sfx.tada();
    buzz([30, 40, 30]);
  };

  // Drag a card onto the pyramid's last card, or tap it and then the card.
  const down = (i: number) => (e: ReactPointerEvent) => {
    if (!fits(mine[i])) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ i, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 });
  };
  const move = (e: ReactPointerEvent) => {
    if (drag) setDrag({ ...drag, dx: e.clientX - drag.x0, dy: e.clientY - drag.y0 });
  };
  const up = (e: ReactPointerEvent) => {
    if (!drag) return;
    const { i, dx, dy } = drag;
    setDrag(null);
    if (Math.hypot(dx, dy) < 8) return setPicked(picked === i ? null : i);
    const onTarget = document.elementsFromPoint(e.clientX, e.clientY).some((el) => el.closest('[data-lay-target]'));
    if (onTarget) layMine(i);
  };

  return (
    <div className="bd bd-pyr fill">
      <PyramidCards
        game={pyr}
        nextRow={flips >= total ? -1 : rowOfFlip(Math.min(flips, total - 1), pyr.rows)}
        onFlip={host && flips < total ? reveal : undefined}
        bubble={bubble}
        lay={seat >= 0 ? { ready: picked !== null || !!drag, onTap: () => picked !== null && layMine(picked) } : undefined}
      />

      {seat >= 0 && (
        <section className="panel bd-my-hand">
          <h3 className="section-title">{t('Your cards')}</h3>
          <div className="bd-my-cards">
            {mine.length ? (
              mine.map((c, i) => {
                const ok = fits(c);
                const dragging = drag?.i === i;
                return (
                  <button
                    key={`${c.value}${c.suit}`}
                    type="button"
                    className={`bd-my-card${ok ? ' can-lay' : ''}${picked === i ? ' picked' : ''}${dragging ? ' dragging' : ''}`}
                    style={dragging ? ({ transform: `translate(${drag.dx}px, ${drag.dy}px)` } as CSSProperties) : undefined}
                    disabled={!ok}
                    aria-pressed={picked === i}
                    onPointerDown={down(i)}
                    onPointerMove={move}
                    onPointerUp={up}
                    onPointerCancel={() => setDrag(null)}
                  >
                    <PlayingCard card={c} size="sm" />
                  </button>
                );
              })
            ) : (
              <span className="hand-empty">{t('All gone')}</span>
            )}
          </div>
          <p className="fine-print">
            {mine.some(fits) ? t('Tap your card, then the turned card. Or drag it there.') : top ? t('Nothing to lay on this one.') : t('Wait for the first card.')}
          </p>
        </section>
      )}

      <section className="panel hands">
        <h3 className="section-title">{t('Hands')}</h3>
        <HandRows count={seats.length}>
          {seats.map((x, i) => (
            <div key={x.player.id} className={`hand-row${lastLaid?.[i]?.length ? ' just-laid' : ''}`}>
              <span className="bd-avatar xs" style={{ background: x.player.color }}>
                <Avatar name={x.player.name} color={x.player.color} photo={x.player.photo} />
              </span>
              <span className="hand-name">{x.player.name}</span>
              {!!lastLaid?.[i]?.length && (
                <span key={on} className="hand-bubble">
                  {t('gives out')} {lastLaid[i].length * sips}
                </span>
              )}
              <span className="hand-cards">
                {pyr.hands[i].length ? pyr.hands[i].map((c, j) => <PlayingCard key={j} card={c} size="sm" />) : <span className="hand-empty">{t('All gone')}</span>}
              </span>
            </div>
          ))}
        </HandRows>
        {pyr.toppedUp && <p className="fine-print">{t('A fresh deck was added to build the pyramid.')}</p>}
      </section>

      {host ? (
        <div className="sticky-action">
          {flips >= total ? (
            <BigButton size="xl" onClick={() => setPyr((p) => (p && !p.over ? { ...p, over: true } : p))}>
              {t('Who drives the bus?')}
            </BigButton>
          ) : (
            <BigButton size="xl" variant="light" onClick={reveal}>
              {t('Flip card {n} of {total}', { n: flips + 1, total })}
            </BigButton>
          )}
        </div>
      ) : (
        <p className="fine-print center">{t('{name} turns the cards.', { name: hostName })}</p>
      )}
    </div>
  );
}

/* ---------- Part 3: the bus, the driver drives on their phone ---------- */

function RideRoom({ driver, ride, setRide, host, hostName, myId, driverOnline, restart, exit }: {
  driver: Player;
  ride: RideOnline | null;
  setRide: (f: (r: RideOnline | null) => RideOnline | null) => void;
  host: boolean;
  hostName: string;
  myId: string;
  driverOnline: boolean;
  restart: () => void;
  exit: () => void;
}) {
  const driving = driver.id === myId;
  // A ride the room already kept (this phone reloaded mid-ride): carry on, no bus pulling up again.
  const [resumed, setResumed] = useState(() => resumeOf(ride));
  const [started, setStarted] = useState(!!resumed);
  const [boarding, setBoarding] = useState(!resumed);
  const ride0 = useCallback(() => setStarted(true), []);
  const boarded = useCallback(() => setBoarding(false), []);
  const [daily, setDaily] = useState<{ best: number; isBest: boolean } | null>(null);
  const finish = useCallback(
    (stats: RideStats) => {
      if (ride?.day) setDaily(recordDaily(stats.drawn, ride.day));
      setRide((r) => (r && !r.stats ? { ...r, stats } : r));
    },
    [ride?.day, setRide],
  );
  // Reloaded after the last right answer but before "Finish the ride": the bus has arrived.
  useEffect(() => {
    if (driving && resumed?.s.done) finish({ attempt: resumed.s.attempt, drunk: resumed.s.drunk, drawn: resumed.s.drawn });
  }, [driving, resumed, finish]);

  // The ride this phone last sent. The host takes one card at a time: once some were lost on the way it
  // turns down all that follow, so the ride goes on from where the room has it.
  const sent = useRef<RideRun | null>(null);
  const [restarts, setRestarts] = useState(0);
  useEffect(() => {
    if (!sent.current || !ride || ride.stats || same(ride.run, sent.current)) return;
    sent.current = null;
    setResumed(resumeOf(ride));
    setRestarts((n) => n + 1);
  }, [ride]);

  if (!ride) {
    if (host) return <BusRide driver={driver} onPlayAgain={restart} onExit={exit} online={{ start: (drive, day) => setRide(() => ({ drive, day, progress: null, run: null, stats: null })) }} />;
    return <Waiting text={driving ? t('{name} picks your road…', { name: hostName }) : t('{name} picks the road…', { name: hostName })} />;
  }

  if (ride.stats) {
    return <RideFinish driver={driver} stats={ride.stats} daily={driving ? daily : null} onPlayAgain={host ? restart : undefined} onExit={host ? exit : undefined} />;
  }

  if (driving) {
    return (
      <>
        {started && !resumed?.s.done && (
          <RideRoad
            key={restarts}
            driver={driver}
            drive={ride.drive}
            day={ride.day}
            resume={resumed}
            onProgress={(progress, run) => {
              sent.current = run;
              setRide((r) => (r && !r.stats ? { ...r, progress, run } : r));
            }}
            onFinish={finish}
          />
        )}
        {boarding && <Boarding driver={driver} road={roadName(ride.drive.road)} onRide={ride0} onDone={boarded} />}
      </>
    );
  }

  // Everyone else watches the ride go.
  const p = ride.progress;
  return (
    <div className="bd bd-turn fill">
      {p && (
        <div className="bd-progress" aria-label={t('{n} of {total}', { n: p.at + 1, total: p.total })}>
          {Array.from({ length: p.total }, (_, i) => (
            <span key={i} className={i < p.at ? 'done' : i === p.at ? (p.outcome ? (p.outcome === 'correct' ? 'done' : 'fail') : 'now') : ''} />
          ))}
        </div>
      )}
      <div className="bd-player">
        <span className="bd-avatar" style={{ background: driver.color }}>
          <Avatar name={driver.name} color={driver.color} photo={driver.photo} />
        </span>
        <span className="bd-player-text">
          <span className="bd-player-name">{driver.name}</span>
          <span className="bd-player-sub">{p ? t('Attempt {n} · {sips} sips', { n: p.attempt, sips: p.drunk }) : roadName(ride.drive.road)}</span>
        </span>
      </div>
      <div className="bd-watch-cards">
        {p?.cards.map((c, i) => <PlayingCard key={i} card={c} />)}
      </div>
      <p className="lead center">
        {!p
          ? t('{name} gets on the bus…', { name: driver.name })
          : p.outcome === 'same'
            ? t('Same value. {name} drinks double.', { name: driver.name })
            : p.outcome === 'wrong'
              ? t('Wrong. {name} drinks and starts over.', { name: driver.name })
              : t('{name} drives on their phone.', { name: driver.name })}
      </p>
      {host && !driverOnline && (
        <div className="sticky-action">
          <p className="fine-print center">{t('{name}’s phone is offline.', { name: driver.name })}</p>
          <BigButton
            size="xl"
            variant="light"
            onClick={() =>
              setRide((r) =>
                r && !r.stats
                  ? { ...r, stats: r.run ? { attempt: r.run.s.attempt, drunk: r.run.s.drunk, drawn: r.run.s.drawn } : { attempt: p?.attempt ?? 1, drunk: p?.drunk ?? 0, drawn: p?.cards.length ?? 0 } }
                  : r,
              )
            }
          >
            {t('End the ride')}
          </BigButton>
        </div>
      )}
    </div>
  );
}

function Waiting({ text }: { text: string }) {
  return (
    <div className="bd">
      <div className="connecting">
        <h2 className="bd-title">{t('Bus Driver')}</h2>
        <p className="lead">{text}</p>
      </div>
    </div>
  );
}
