import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import Alert from '../../components/Alert';
import { OnTurn } from '../../components/BankDice';
import BigButton from '../../components/BigButton';
import Bubble from '../../components/Bubble';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import GoldCoin from '../../components/GoldCoin';
import NextName from '../../components/NextName';
import RuleNote from '../../components/RuleNote';
import WhoStarts from '../../components/WhoStarts';
import { t } from '../../i18n';
import { reducedMotion } from '../../lib/cardFly';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { pick } from '../../lib/random';
import { useCrewButton, usePlaying, useResetButton } from '../../lib/turn';
import { useApp } from '../../state/AppState';
import type { GameProps } from '../types';
import box from './box.webp?inline';
import { circled, closed, done, edge, evenCircle, IN_A_ROW, land, MAX_RULE, nearlyClosed, newGame, newLine, outline, pen, START, within, write, type Game, type Line, type Point } from './logic';
import './PizzaBox.css';
import { toss, type Frame } from './toss';

/** How long the finished circle shows before the note for its rule covers the box. */
const SHOW_MS = 550;
/** How high the hand holds the coin (toss.ts throws it from there). */
const HELD = 0.16;

export default function PizzaBox({ players, exit }: GameProps) {
  const known = useApp().knows('pizza-box');
  const [starterId, setStarterId] = useState(() => pick(players).id);
  const [g, setG] = useState<Game | null>(null);
  const [asking, setAsking] = useState(false);
  // A circle someone wants to read.
  const [peek, setPeek] = useState<number | null>(null);
  // The line stopped too soon.
  const [again, setAgain] = useState(false);
  usePlaying(!!g);
  useCrewButton(g ? null : 'crew');
  useResetButton(g && g.phase !== 'over' && g.spots.length > 0 ? () => setAsking(true) : null);
  const over = g?.phase === 'over';
  useEffect(() => {
    if (over) celebrate();
  }, [over]);

  if (!g) {
    return (
      <div className="bd">
        <WhoStarts players={players} starterId={starterId} onPick={setStarterId} lead={!known && t('Throw the coin into the box. Then it goes round to the left.')} />
        <div className="sticky-action">
          <BigButton size="xl" onClick={() => setG(newGame(players.length, Math.max(0, players.findIndex((p) => p.id === starterId))))}>
            {t('Let’s go')}
          </BigButton>
        </div>
      </div>
    );
  }

  const next = (n: Game) => {
    setPeek(null);
    setAgain(false);
    setG(n);
  };
  const look = (i: number) => setPeek(i === peek ? null : i);

  if (over) {
    return (
      <div className="bd" onClick={() => setPeek(null)}>
        <div className="bd-head center">
          <span className="kicker">{t('Rules in the box: {n}', { n: g.spots.length })}</span>
          <h2 className="bd-title big">{g.row < IN_A_ROW ? t('The box is full') : t('No free spot left to hit')}</h2>
        </div>
        <Box g={g} peek={peek} onPeek={look} />
        <Finished game="pizza-box" end />
        <EndActions
          again={() => {
            setPeek(null);
            setG(null);
          }}
          exit={exit}
        />
      </div>
    );
  }

  const SUB = {
    flick: t('Hold the coin and throw it into the box'),
    draw: again ? t('Go all the way round the coin') : t('Draw a circle round the coin'),
    write: t('Write a rule for your circle'),
    do: t('A rule: do what it says'),
    over: '',
  };
  const hit = g.phase === 'do' && g.hit != null ? g.spots[g.hit] : null;

  return (
    <div className="bd pz" onClick={() => setPeek(null)}>
      <OnTurn player={players[g.turn] ?? players[0]} sub={SUB[g.phase]} />
      <Box
        g={g}
        peek={peek}
        onPeek={look}
        onLanded={(p) => next(land(g, p))}
        onDrawn={(reach) => next(circled(g, reach))}
        onOpenLine={() => setAgain(true)}
      />
      {/* Its room is always there, and so is the button's: the box never moves. */}
      <div className="pz-room" aria-live="polite">
        {hit && (
          <p className="pz-rule" style={{ background: hit.color }}>
            {hit.rule}
          </p>
        )}
      </div>
      {g.phase === 'write' && <RuleNote title={t('Write a rule for your circle')} sub={t('Whoever lands in it has to do it.')} max={MAX_RULE} color={g.color} onSave={(rule) => next(write(g, rule))} />}
      <div className={`sticky-action${hit ? '' : ' pz-idle'}`}>
        <BigButton size="xl" variant="light" onClick={() => next(done(g))}>
          <NextName text={t('Next: {name} →')} name={players[(g.turn + 1) % players.length].name} />
        </BigButton>
      </div>

      {asking && (
        <Alert
          title={t('Start over?')}
          text={t('Every rule in the box is wiped.')}
          action={t('Start over')}
          onConfirm={() => {
            setAsking(false);
            setPeek(null);
            setG(null);
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/** A closed line through the points, rounded at each of them (the floor is 100 wide). */
function closedPath(points: Point[]) {
  const mid = (a: Point, b: Point) => `${((a.x + b.x) * 50).toFixed(2)} ${((a.y + b.y) * 50).toFixed(2)}`;
  const last = points[points.length - 1];
  return `M${mid(last, points[0])}${points.map((p, i) => `Q${(p.x * 100).toFixed(2)} ${(p.y * 100).toFixed(2)} ${mid(p, points[(i + 1) % points.length])}`).join('')}Z`;
}

/**
 * The open box with its circles, and the coin. In 'flick' the coin can be held and thrown; in 'draw' the pen
 * goes round it. Positions are in widths of the box's floor.
 */
function Box({
  g,
  peek,
  onPeek,
  onLanded,
  onDrawn,
  onOpenLine,
}: {
  g: Game;
  peek: number | null;
  onPeek: (i: number) => void;
  onLanded?: (p: Point) => void;
  onDrawn?: (reach: number[]) => void;
  onOpenLine?: () => void;
}) {
  const floor = useRef<HTMLDivElement>(null);
  const coin = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLSpanElement>(null);
  const shadow = useRef<HTMLSpanElement>(null);
  const ink = useRef<SVGPathElement>(null);
  const drag = useRef<{ id: number; dx: number; dy: number; at: Point; pts: { x: number; y: number; t: number }[] } | null>(null);
  // The pen lies over the circles: a tap with it reads the one below.
  const tapped = useRef(false);
  const line = useRef<{ id: number; line: Line; d: string; from: Point } | null>(null);
  const timers = useRef<number[]>([]);
  // Between letting go and lying still; between the last stroke and the note.
  const [busy, setBusy] = useState(false);
  const [shape, setShape] = useState<number[] | null>(null);
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);
  const later = (run: () => void, ms: number) => void timers.current.push(window.setTimeout(run, ms));

  const ready = !!onLanded && g.phase === 'flick' && !busy;
  const drawing = !!onDrawn && g.phase === 'draw' && !busy && !shape;

  /** Where the coin and its shadow are drawn; higher is nearer, so bigger. */
  const looks = (f: Pick<Frame, 'x' | 'y' | 'z'> & Partial<Frame>, unit: (n: number) => string) => ({
    coin: `translate(${unit(f.x)}, ${unit(f.y)}) scale(${(1 + f.z * 0.9).toFixed(4)})`,
    body: `rotateZ(${f.heading ?? 0}deg) rotateX(${f.tilt ?? 0}deg) rotateZ(${f.spin ?? 0}deg)`,
    // A coin on its edge throws a thin shadow; one in the air a paler one, further off.
    shadow: `translate(${unit(f.x + 0.008 + f.z * 0.28)}, ${unit(f.y + 0.012 + f.z * 0.34)}) rotate(${f.heading ?? 0}deg) scale(1, ${Math.max(0.22, Math.abs(Math.cos(((f.tilt ?? 0) * Math.PI) / 180))).toFixed(3)})`,
    dim: Math.max(0.35, 1 - f.z * 1.6),
  });
  const cqw = (n: number) => `${+(n * 100).toFixed(3)}cqw`;
  /** Puts the coin there, for good. */
  const put = (f: Parameters<typeof looks>[0]) => {
    const l = looks(f, cqw);
    if (coin.current) coin.current.style.transform = l.coin;
    if (body.current) body.current.style.transform = l.body;
    if (shadow.current) Object.assign(shadow.current.style, { transform: l.shadow, opacity: String(l.dim) });
  };
  /** Moves it through these pictures; it is already put where the last one leaves it. */
  const play = (frames: Parameters<typeof looks>[0][], duration: number, easing = 'linear') => {
    const w = floor.current?.offsetWidth ?? 0;
    const all = frames.map((f) => looks(f, (n) => `${(n * w).toFixed(2)}px`));
    coin.current?.animate(all.map((l) => ({ transform: l.coin, easing })), { duration });
    body.current?.animate(all.map((l) => ({ transform: l.body, easing })), { duration });
    shadow.current?.animate(all.map((l) => ({ transform: l.shadow, opacity: l.dim, easing })), { duration });
  };

  // For the next player the coin hops from the box back to its place in front of it.
  const from = useRef<Point | null>(null);
  useLayoutEffect(() => {
    if (g.phase !== 'flick') {
      from.current = g.coin;
      return;
    }
    const at = from.current;
    from.current = null;
    put({ ...START, z: 0 });
    if (at && !reducedMotion()) play([{ ...at, z: 0 }, { x: (at.x + START.x) / 2, y: (at.y + START.y) / 2, z: 0.24 }, { ...START, z: 0 }], 460, 'ease-in-out');
  }, [g.phase]);

  const onTable = (e: { clientX: number; clientY: number }) => {
    const r = floor.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.width };
  };

  const fling = (at: Point, v: Point) => {
    const { frames, knocks, ms, to } = toss(at, v);
    setBusy(true);
    const calm = reducedMotion();
    put(frames[frames.length - 1]);
    if (!calm) {
      play(frames, ms);
      for (const k of knocks) later(k.force > 0.45 ? sfx.pop : sfx.tick, k.at);
    }
    later(
      () => {
        setBusy(false);
        buzz(12);
        onLanded?.(to);
      },
      calm ? 150 : ms,
    );
  };

  const grab = (e: ReactPointerEvent) => {
    if (!ready || drag.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    for (const el of [coin.current, body.current, shadow.current]) el?.getAnimations?.().forEach((a) => a.cancel());
    const p = onTable(e);
    drag.current = { id: e.pointerId, dx: START.x - p.x, dy: START.y - p.y, at: START, pts: [{ ...p, t: e.timeStamp }] };
    coin.current?.classList.add('held');
    put({ ...START, z: HELD });
    buzz(6);
  };
  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const p = onTable(e);
    d.pts.push({ ...p, t: e.timeStamp });
    if (d.pts.length > 8) d.pts.shift();
    // Right under the finger, wherever it goes.
    d.at = { x: p.x + d.dx, y: p.y + d.dy };
    put({ ...d.at, z: HELD });
  };
  const back = () => {
    const d = drag.current;
    drag.current = null;
    coin.current?.classList.remove('held');
    put({ ...START, z: 0 });
    if (d && !reducedMotion()) play([{ ...d.at, z: HELD }, { ...START, z: 0 }], 260, 'cubic-bezier(0.23, 1, 0.32, 1)');
  };
  const letGo = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const pts = [...d.pts, { ...onTable(e), t: e.timeStamp }];
    const b = pts[pts.length - 1];
    // The swing is what the hand did in its last moment.
    const a = pts.find((q) => q.t >= b.t - 90)!;
    const dt = Math.max(1, b.t - a.t) / 1000;
    const v = { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
    // Put down in front of the box: no throw.
    if (v.y > -0.3 && d.at.y > 1) return back();
    drag.current = null;
    coin.current?.classList.remove('held');
    fling(d.at, v);
  };

  const finish = (reach: number[]) => {
    line.current = null;
    sfx.pop();
    buzz(12);
    setShape(reach);
    later(() => {
      setShape(null);
      onDrawn?.(reach);
    }, SHOW_MS);
  };
  const stroke = (e: ReactPointerEvent) => {
    const l = line.current;
    if (!l || l.id !== e.pointerId || !g.coin) return;
    const p = pen(l.line, g.coin, onTable(e));
    if (!p) return;
    l.d += `${l.d ? 'L' : 'M'}${(p.x * 100).toFixed(2)} ${(p.y * 100).toFixed(2)}`;
    ink.current?.setAttribute('d', l.d);
    if (closed(l.line)) finish(outline(l.line));
  };
  const penDown = (e: ReactPointerEvent) => {
    if (!drawing || line.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    line.current = { id: e.pointerId, line: newLine(), d: '', from: onTable(e) };
    tapped.current = false;
    stroke(e);
  };
  const penUp = (e: ReactPointerEvent) => {
    const l = line.current;
    if (!l || l.id !== e.pointerId) return;
    if (nearlyClosed(l.line)) return finish(outline(l.line));
    line.current = null;
    ink.current?.setAttribute('d', '');
    // No finger holds quite still.
    const to = onTable(e);
    tapped.current = Math.hypot(to.x - l.from.x, to.y - l.from.y) < 0.03;
    if (!tapped.current) onOpenLine?.();
  };

  const fresh = shape ?? (g.phase === 'write' ? g.reach : null);
  const seen = peek == null ? null : g.spots[peek];
  return (
    <div className="pz-table">
      <img className="pz-box" src={box} alt="" draggable={false} />
      <div className="pz-floor" ref={floor}>
        <svg className={`pz-ink${g.hit != null ? ' hitting' : ''}`} viewBox="0 0 100 100" role="group" aria-label={t('Rules in the box: {n}', { n: g.spots.length })}>
          {fresh && g.coin && <path className="pz-spot new" d={closedPath(edge({ ...g.coin, reach: fresh }))} style={{ color: g.color }} />}
          {/* The oldest last: it lies on top, as it does in logic.ts. */}
          {g.spots
            .map((s, i) => (
              <path
                key={i}
                className={`pz-spot${g.hit === i ? ' hit' : ''}`}
                d={closedPath(edge(s))}
                style={{ color: s.color }}
                role="button"
                tabIndex={0}
                aria-label={t('Rule {n}', { n: i + 1 })}
                aria-expanded={peek === i}
                onClick={(e) => {
                  e.stopPropagation();
                  onPeek(i);
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' && e.key !== ' ') return;
                  e.preventDefault();
                  onPeek(i);
                }}
              />
            ))
            .reverse()}
          {drawing && <path className="pz-line" ref={ink} style={{ color: g.color }} />}
        </svg>
        {g.phase !== 'over' && (
          <>
            <span className="pz-shadow" ref={shadow} aria-hidden="true" />
            {/* A key or a screen reader's tap (no pointer, so detail is 0) throws it too. */}
            <button
              type="button"
              className={`pz-coin${ready ? ' ready' : ''}`}
              ref={coin}
              disabled={!ready}
              aria-label={t('Coin: throw it into the box')}
              onPointerDown={grab}
              onPointerMove={move}
              onPointerUp={letGo}
              onPointerCancel={back}
              onClick={(e) => ready && !e.detail && fling(START, { x: Math.random() - 0.5, y: -1 - 2 * Math.random() })}
            >
              <GoldCoin ref={body} />
            </button>
          </>
        )}
        {drawing && (
          <button
            type="button"
            className="pz-pen"
            aria-label={t('Draw a circle round the coin')}
            onPointerDown={penDown}
            onPointerMove={stroke}
            onPointerUp={penUp}
            onPointerCancel={penUp}
            onClick={(e) => {
              if (!e.detail && g.coin) return finish(evenCircle(g.coin));
              const i = tapped.current ? g.spots.findIndex((s) => within(s, onTable(e))) : -1;
              if (i < 0) return;
              e.stopPropagation();
              onPeek(i);
            }}
          />
        )}
        {seen && (
          <Bubble key={peek} x={seen.x} y={Math.min(...edge(seen).map((p) => p.y))}>
            {seen.rule}
          </Bubble>
        )}
      </div>
    </div>
  );
}
