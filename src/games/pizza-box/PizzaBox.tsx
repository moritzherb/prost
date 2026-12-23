import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import Alert from '../../components/Alert';
import { OnTurn } from '../../components/BankDice';
import BigButton from '../../components/BigButton';
import EndActions from '../../components/EndActions';
import Finished from '../../components/Finished';
import NextName from '../../components/NextName';
import WhoStarts from '../../components/WhoStarts';
import { t } from '../../i18n';
import { reducedMotion } from '../../lib/cardFly';
import { buzz, celebrate, sfx } from '../../lib/fx';
import { pick } from '../../lib/random';
import { useCrewButton, usePlaying, useResetButton } from '../../lib/turn';
import { useApp } from '../../state/AppState';
import type { GameProps } from '../types';
import { along, done, land, MAX_RULE, newGame, R, slide, START, write, type Game, type Point } from './logic';
import './PizzaBox.css';

/** The table is the lid (a square) and a strip below it where the coin waits: 1 wide, TABLE_H high. */
const TABLE_H = 1.3;

export default function PizzaBox({ players, exit }: GameProps) {
  const known = useApp().knows('pizza-box');
  const [starterId, setStarterId] = useState(() => pick(players).id);
  const [g, setG] = useState<Game | null>(null);
  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState(false);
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
        <WhoStarts players={players} starterId={starterId} onPick={setStarterId} lead={!known && t('Flick the coin onto the box. Then it goes round to the left.')} />
        <div className="sticky-action">
          <BigButton size="xl" onClick={() => setG(newGame(players.length, Math.max(0, players.findIndex((p) => p.id === starterId))))}>
            {t('Let’s go')}
          </BigButton>
        </div>
      </div>
    );
  }

  if (over) {
    return (
      <div className="bd">
        <div className="bd-head center">
          <span className="kicker">{t('Rules on the box: {n}', { n: g.spots.length })}</span>
          <h2 className="bd-title big">{t('The box is full')}</h2>
        </div>
        <Lid g={g} />
        <Finished game="pizza-box" end />
        <EndActions
          again={() => {
            setDraft('');
            setG(null);
          }}
          exit={exit}
        />
      </div>
    );
  }

  const up = players[g.turn] ?? players[0];
  // The next player who isn't missing a turn (as advance() in logic.ts picks them).
  let ni = (g.turn + 1) % players.length;
  for (let k = 0; k < players.length && g.skip[ni]; k++) ni = (ni + 1) % players.length;
  const next = players[ni];
  const said =
    g.last === 'off'
      ? t('Off the box: {name} misses the next turn.', { name: players[g.by ?? 0]?.name ?? '' })
      : g.last === 'tight'
        ? t('Too close to a circle for a new one. Nothing happens.')
        : '';
  const skipped = g.skipped.map((i) => players[i]?.name).filter(Boolean);

  return (
    <div className="bd pz">
      <OnTurn
        player={up}
        sub={g.phase === 'flick' ? t('Swipe the coin up onto the box') : g.phase === 'write' ? t('An empty spot: write a rule for it') : t('A rule: do what it says')}
      />
      {g.phase === 'flick' && (said || skipped.length > 0) && (
        <p className="pz-said center" aria-live="polite">
          {said}
          {skipped.length > 0 && ` ${t('{names} misses this turn.', { names: skipped.join(', ') })}`}
        </p>
      )}
      <Lid
        g={g}
        onLanded={(p) => {
          const n = land(g, p);
          if (n.last === 'off') buzz(30);
          else sfx.pop();
          setG(n);
        }}
      />

      {g.phase === 'write' && (
        <>
          <section className="panel pz-card">
            <textarea
              enterKeyHint="done"
              className="friends-input preset-input pz-input"
              value={draft}
              maxLength={MAX_RULE}
              rows={3}
              placeholder={t('e.g. Everyone with glasses drinks')}
              aria-label={t('Your rule')}
              onChange={(e) => setDraft(e.target.value)}
            />
          </section>
          <div className="sticky-action">
            <BigButton
              size="xl"
              disabled={!draft.trim()}
              onClick={() => {
                setG(write(g, draft));
                setDraft('');
              }}
            >
              {t('Save the rule')}
            </BigButton>
          </div>
        </>
      )}

      {g.phase === 'do' && g.hit != null && (
        <>
          <section className="panel pz-card" aria-live="polite">
            <span className="kicker">{t('Rule {n}', { n: g.hit + 1 })}</span>
            <p className="pz-rule">{g.spots[g.hit].rule}</p>
          </section>
          <div className="sticky-action">
            <BigButton size="xl" variant="light" onClick={() => setG(done(g))}>
              <NextName text={t('Next: {name} →')} name={next.name} />
            </BigButton>
          </div>
        </>
      )}

      {asking && (
        <Alert
          title={t('Start over?')}
          text={t('Every rule on the box is wiped.')}
          action={t('Start over')}
          onConfirm={() => {
            setAsking(false);
            setDraft('');
            setG(null);
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/**
 * The box lid with its circles, and the coin. With `onLanded` the coin can be flicked: drag it and
 * let go; the speed of the last moment of the drag sends it sliding until it stops.
 */
function Lid({ g, onLanded }: { g: Game; onLanded?: (p: Point) => void }) {
  const table = useRef<HTMLDivElement>(null);
  const coin = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; pts: { x: number; y: number; t: number }[] } | null>(null);
  const [moving, setMoving] = useState(false);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const canFlick = !!onLanded && g.phase === 'flick' && !moving;
  // The coin sits where it stopped until the next flick starts from the bottom again. While it
  // slides, the animation places it.
  const rest = canFlick || moving ? START : (g.coin ?? START);

  const place = (p: Point) => {
    const el = coin.current;
    if (el) el.style.transform = `translate(${p.x * 100}cqw, ${p.y * 100}cqw) translate(-50%, -50%)`;
  };
  // Also when a slide ends in the next flick (off the box): the slide left the coin where it stopped.
  useEffect(() => place(rest), [rest.x, rest.y, canFlick]);

  const toLid = (e: { clientX: number; clientY: number }) => {
    const box = table.current!.getBoundingClientRect();
    return { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.width };
  };

  const down = (e: ReactPointerEvent) => {
    if (!canFlick) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, pts: [{ ...toLid(e), t: e.timeStamp }] };
  };
  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const p = toLid(e);
    d.pts.push({ ...p, t: e.timeStamp });
    if (d.pts.length > 8) d.pts.shift();
    // The coin follows the finger a little, without leaving its strip.
    place({ x: Math.min(0.95, Math.max(0.05, p.x)), y: Math.min(TABLE_H - 0.05, Math.max(START.y - 0.08, p.y)) });
  };
  const up = (e: ReactPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId || !onLanded) return;
    const pts = [...d.pts, { ...toLid(e), t: e.timeStamp }];
    const recent = pts.filter((q) => q.t >= pts[pts.length - 1].t - 90);
    const a = recent[0];
    const b = recent[recent.length - 1];
    const dt = Math.max(1, b.t - a.t) / 1000;
    const v = { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
    // Only a flick upwards counts; anything else puts the coin back.
    if (v.y > -0.3) return place(START);
    const from = START;
    const { to, ms } = slide(from, v);
    const time = reducedMotion() ? Math.min(ms, 150) : ms;
    setMoving(true);
    sfx.tick();
    const t0 = performance.now();
    const step = (now: number) => {
      const k = now - t0;
      place(along(from, to, k, time));
      if (k < time) raf.current = requestAnimationFrame(step);
      else {
        setMoving(false);
        onLanded(to);
      }
    };
    raf.current = requestAnimationFrame(step);
  };

  return (
    <div className={`pz-table${canFlick ? ' ready' : ''}`} ref={table}>
      <div className="pz-lid" role="img" aria-label={t('Rules on the box: {n}', { n: g.spots.length })}>
        {g.spots.map((s, i) => (
          <span
            key={i}
            className={`pz-spot${g.hit === i ? ' hit' : ''}`}
            style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: `${R * 200}%`, height: `${R * 200}%` }}
          >
            {i + 1}
          </span>
        ))}
        {g.phase === 'write' && g.at && <span className="pz-spot new" style={{ left: `${g.at.x * 100}%`, top: `${g.at.y * 100}%`, width: `${R * 200}%`, height: `${R * 200}%` }} />}
      </div>
      <div
        className="pz-coin"
        ref={coin}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          drag.current = null;
          place(START);
        }}
        role={canFlick ? 'button' : undefined}
        aria-label={canFlick ? t('Coin: swipe it up') : undefined}
      />
    </div>
  );
}
