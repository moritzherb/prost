import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../i18n';
import { buzz, sfx } from '../lib/fx';
import { setHeld } from '../lib/hold';
import { load, save } from '../lib/storage';
import { topLayer } from '../lib/themeColor';
import { useRoom } from '../net/RoomProvider';
import { useShared } from '../net/shared';
import { desired, loadConfig, onConfigChange, saveConfig, turnOff } from './config';
import Stepper from '../components/Stepper';
import { cleanState, close, colorOf, disable, enable, initial, MAX_MINUTES, MIN_MINUTES, rescope, resumeAfter, tick, type ShotEvent, type ShotRange, type ShotState } from './logic';

/*
 * Shot-o-Clock over the whole app (mounted once, in App). Outside a room this phone runs its own
 * schedule. In a room the host's phone runs it and shares it under its own key: every phone shows
 * the same event, with the same colour, and the game under it holds still on every phone until
 * the host closes it. A guest's own schedule rests meanwhile, so two timers never run at once.
 */

const STATE = 'shot:state';
/** Last time this phone looked after the room's schedule instead of its own (see resumeAfter). */
const ROOM_AT = 'shot:roomAt';
/** The event this phone last rang for: a reload or a message twice never rings again. */
const RUNG = 'shot:rung';
/** A guest who closed the room's event (waits for the host), or carried on without the host. */
const DISMISSED = 'shot:dismissed';
const RELEASED = 'shot:released';

const newId = () => {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
};

type Update = (fn: (s: ShotState) => ShotState) => void;

/**
 * Keeps a schedule going: follows the setting (or the night) and fires once the time has come.
 * Looks every second and the moment the app is back in front: a phone that was locked when the
 * time came shows the event as soon as it's unlocked (its clock, not a timer that slept, decides).
 */
function useSchedule(update: Update, prefix: string, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const run = () =>
      update((cur) => {
        const d = desired();
        const now = Date.now();
        let s = rescope(cur, prefix + d.scope);
        s = d.on ? enable(s, d.range, now, Math.random) : disable(s);
        return tick(s, now, Math.random, newId);
      });
    run();
    const id = window.setInterval(run, 1000);
    const visible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('pageshow', run);
    window.addEventListener('focus', run);
    const stop = onConfigChange(run);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('pageshow', run);
      window.removeEventListener('focus', run);
      stop();
    };
  }, [update, prefix, active]);
}

/** While held: the game under it takes no taps or keys, its clocks stop (lib/hold.ts), and the strip under the clock takes the colour. */
function useHold(held: boolean, color: string | null) {
  useEffect(() => {
    if (!held) return;
    setHeld(true);
    const root = document.getElementById('root');
    root?.setAttribute('inert', '');
    return () => {
      setHeld(false);
      root?.removeAttribute('inert');
    };
  }, [held]);
  useEffect(() => {
    if (!color) return;
    const layer = topLayer(color);
    return () => layer.release();
  }, [color]);
}

/** Rings once for an event, on this phone: not again after a reload or a message that came twice. */
function useRing(event: ShotEvent | null) {
  const id = event?.id;
  useEffect(() => {
    if (!id || load<string | null>(RUNG, null) === id) return;
    save(RUNG, id);
    sfx.ring();
  }, [id]);
}

/** How often the phone buzzes again while an event shows. */
const BUZZ_EVERY_MS = 2000;

/** The phone vibrates the moment an event comes and keeps on until it is closed (on this phone). */
function useAlarmBuzz(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const once = () => buzz([300, 120, 300, 120, 300]);
    once();
    const id = window.setInterval(once, BUZZ_EVERY_MS);
    return () => window.clearInterval(id);
  }, [on]);
}

export default function ShotOClock() {
  const room = useRoom();
  // A room that closed or was lost keeps its code (for the join screen), but has no host to wait for.
  if (room.role && room.code && room.status !== 'closed' && room.status !== 'error') return <RoomShot key={`${room.code}:${room.role}`} />;
  return <LocalShot />;
}

/** On this phone alone: its own schedule, kept in storage (a reload carries on). */
function LocalShot() {
  const [state, setState] = useState<ShotState>(() => {
    const s = cleanState(load<unknown>(STATE, null), desired().scope);
    // Back from a room: what came due meanwhile starts over instead of going off at once.
    const away = load<number>(ROOM_AT, 0);
    save(ROOM_AT, 0);
    return away ? resumeAfter(s, away, Date.now(), Math.random) : s;
  });
  useEffect(() => save(STATE, state), [state]);
  const update = useCallback<Update>((fn) => setState(fn), []);
  useSchedule(update, '', true);
  const event = state.event;
  useRing(event);
  useAlarmBuzz(!!event);
  useHold(!!event, event ? colorOf(event.color).bg : null);
  if (!event) return null;
  const source = desired();
  return (
    <EventView
      event={event}
      mode="local"
      night={source.source === 'night'}
      range={state}
      onClose={(again, range) => {
        if (!again) turnOff(source.scope);
        else if (range) saveConfig({ ...loadConfig(), ...range });
        setState((s) => close(s, event.id, again, Date.now(), Math.random, range));
      }}
    />
  );
}

interface Shared {
  shot: ShotState | null;
}

/** In a room: the host runs the schedule for everyone; guests show it and wait for the host. */
function RoomShot() {
  const { state, set, room, isHost } = useShared<Shared>('soc', { shot: null }, undefined, undefined, refuseGuests);
  const prefix = `room:${room.code}:`;
  const update = useCallback<Update>(
    (fn) =>
      set((prev) => {
        const base = prev.shot ?? initial(prefix + desired().scope);
        const next = fn(base);
        return next === base ? prev : { shot: next };
      }),
    [set, prefix],
  );
  useSchedule(update, prefix, isHost);
  // This phone's own schedule rests while it's here (see LocalShot).
  useEffect(() => {
    save(ROOM_AT, Date.now());
    const id = window.setInterval(() => save(ROOM_AT, Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);
  const shot = state.shot;
  const event = shot?.event ?? null;
  const [dismissed, setDismissed] = useState(() => load<string | null>(DISMISSED, null));
  const [released, setReleased] = useState(() => load<string | null>(RELEASED, null));
  const showing = !!event && released !== event.id;
  const waiting = showing && !isHost && dismissed === event.id;
  useRing(showing ? event : null);
  useAlarmBuzz(showing && !waiting);
  useHold(showing, showing && !waiting ? colorOf(event.color).bg : null);
  if (!showing) return null;
  const hostMember = room.members.find((m) => m.host);
  if (isHost) {
    const source = desired();
    return (
      <EventView
        event={event}
        mode="host"
        night={source.source === 'night'}
        range={shot!}
        onClose={(again, range) => {
          if (!again) turnOff(source.scope);
          else if (range) saveConfig({ ...loadConfig(), ...range });
          update((s) => close(s, event.id, again, Date.now(), Math.random, range));
        }}
      />
    );
  }
  if (waiting)
    return (
      <Waiting
        host={hostMember?.name}
        // The host is never offline in its own list: that it is gone shows on this phone's link to it.
        hostAway={room.status !== 'open' || !hostMember?.online}
        onRelease={() => {
          save(RELEASED, event.id);
          setReleased(event.id);
        }}
      />
    );
  return (
    <EventView
      event={event}
      mode="guest"
      host={hostMember?.name}
      onClose={() => {
        save(DISMISSED, event.id);
        setDismissed(event.id);
      }}
    />
  );
}

/** Guests never change the room's Shot-o-Clock: only the host's phone does. */
const refuseGuests = () => false;

/**
 * The event: the whole screen one colour, its name across it. On a phone held upright it's drawn
 * sideways, so the word runs along the long side (turn the phone to read it); the X sits top left
 * of that sideways frame. Only the X closes it, and closing asks first.
 */
function EventView({
  event,
  mode,
  night,
  range,
  host,
  onClose,
}: {
  event: ShotEvent;
  mode: 'local' | 'host' | 'guest';
  night?: boolean;
  range?: { min: number; max: number };
  host?: string;
  onClose: (again: boolean, range?: ShotRange) => void;
}) {
  const c = colorOf(event.color);
  const [asking, setAsking] = useState(false);
  // The next one's earliest and latest, picked again here (kept as the setting for the ones after).
  const [pick, setPick] = useState<ShotRange>(() => ({ min: range?.min ?? MIN_MINUTES, max: range?.max ?? MIN_MINUTES + 1 }));
  const minutes = (n: number) => t('{n} min', { n });
  const name = t(c.name);
  // The word fills the frame's width (the longest names, in German, too) without spilling over its
  // height: about 0.75 em a letter in this type; measured again once drawn, in case a font runs wider.
  const size = `min(${(88 / (0.75 * Math.max(3, name.length))).toFixed(1)}cqw, 60cqh)`;
  const word = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const el = word.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    const fit = () => {
      el.style.fontSize = size;
      const room = box.clientWidth * 0.92;
      if (el.scrollWidth > room) el.style.fontSize = `${(parseFloat(getComputedStyle(el).fontSize) * room) / el.scrollWidth}px`;
    };
    fit();
    document.fonts?.ready.then(fit).catch(() => {});
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    return () => watch.disconnect();
  }, [size]);
  return createPortal(
    <div className="shot" style={{ '--shot-bg': c.bg, '--shot-ink': c.ink } as CSSProperties} role="alertdialog" aria-modal="true" aria-label={t('Shot-o-Clock: touch something {color}!', { color: name })}>
      <div className="shot-frame">
        <button type="button" className="shot-x" aria-label={t('Close')} onClick={() => (mode === 'guest' ? onClose(false) : setAsking(true))}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <p className="shot-kicker">{t('Shot-o-Clock! Touch something')}</p>
        <p ref={word} className="shot-word" style={{ fontSize: size }}>
          {name}
        </p>
        {mode === 'guest' && <p className="shot-note">{host ? t('{name} carries on the game once everyone’s back.', { name: host }) : t('The host carries on the game once everyone’s back.')}</p>}
        {asking && (
          <div className="shot-ask" role="dialog" aria-modal="true" aria-labelledby="shot-ask-title">
            <h2 id="shot-ask-title">{t('Another Shot-o-Clock?')}</h2>
            <p>
              {t('The next one comes at a random moment, {min} to {max} minutes from now.', { min: pick.min, max: pick.max })}{' '}
              {mode === 'host' ? t('This counts for everyone in the room.') : night ? t('This counts for tonight’s game night.') : t('This counts for this phone.')}
            </p>
            <div className="shot-range">
              <Stepper label={t('At the earliest')} value={pick.min} min={MIN_MINUTES} max={MAX_MINUTES - 1} name={minutes} onChange={(min) => setPick({ min, max: Math.max(pick.max, min + 1) })} />
              <Stepper label={t('At the latest')} value={pick.max} min={MIN_MINUTES + 1} max={MAX_MINUTES} name={minutes} onChange={(max) => setPick({ max, min: Math.min(pick.min, max - 1) })} />
            </div>
            <div className="shot-ask-actions">
              <button type="button" className="shot-btn primary" onClick={() => onClose(true, pick)}>
                {t('Start another timer')}
              </button>
              <button type="button" className="shot-btn" onClick={() => onClose(false)}>
                {mode === 'host' ? t('No more, for everyone') : night ? t('No more tonight') : t('Turn Shot-o-Clock off')}
              </button>
              <button type="button" className="shot-btn quiet" onClick={() => setAsking(false)}>
                {t('Back')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** A guest who closed the event: the game holds until the host carries on (or carry on alone, if the host has gone). */
function Waiting({ host, hostAway, onRelease }: { host?: string; hostAway: boolean; onRelease: () => void }) {
  return createPortal(
    <div className="shot-wait" role="alertdialog" aria-modal="true" aria-labelledby="shot-wait-title">
      <div className="shot-wait-card">
        <h2 id="shot-wait-title">{t('Shot-o-Clock')}</h2>
        <p>{host ? t('Waiting for {name} to carry on…', { name: host }) : t('Waiting for the host to carry on…')}</p>
        {hostAway && (
          <button type="button" className="shot-btn" onClick={onRelease}>
            {t('The host is gone: carry on')}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
