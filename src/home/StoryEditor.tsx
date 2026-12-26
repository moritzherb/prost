import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import Alert from '../components/Alert';
import BigButton from '../components/BigButton';
import { BinIcon, CloseIcon } from '../components/Icons';
import Tap from '../components/Tap';
import { t } from '../i18n';
import { buzz, sfx } from '../lib/fx';
import { useLayer } from '../lib/layers';
import { storyFile, VIDEO_MAX_MB, VIDEO_MAX_S, type StoryFile } from '../lib/storyFile';
import { postStory, STORY_TEXT_MAX, STORY_TEXTS, type StoryText } from '../net/social';
import { fadeOut, placed, playFilm, problem, Screen } from './StoryViewer';

const COLOURS = ['#ffffff', '#000000', '#b8f01e', '#ffd60a', '#ff453a', '#ff5fa2', '#0a84ff'];
/** The smallest and biggest a text gets between two fingers. */
const SMALL = 0.5;
const BIG = 4;
/** A finger that moved less than this meant the text itself (px). */
const STILL = 6;

type Placed = StoryText & { key: number };
const clamp = (v: number, from: number, to: number) => Math.min(to, Math.max(from, v));
/** Enough digits for a pixel on any phone. */
const round = (v: number) => Math.round(v * 10_000) / 10_000;

/** A picture or video before it is posted: texts on it, dragged with a finger, sized with two, tapped to change. */
export default function StoryEditor({ picked, onAgain, onClose, onPosted }: { picked: File; onAgain: () => void; onClose: () => void; onPosted: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const bin = useRef<HTMLSpanElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const [file, setFile] = useState<{ of: File; ready: StoryFile; url: string }>();
  const [bad, setBad] = useState<string | null>(null);
  const [texts, setTexts] = useState<Placed[]>([]);
  const [writing, setWriting] = useState<{ key: number | null; t: string; c: string } | null>(null);
  const [drag, setDrag] = useState<{ key: number; over: boolean } | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const keys = useRef(0);
  const ready = file?.of === picked ? file : undefined;

  useEffect(() => {
    let url = '';
    let on = true;
    setBad(null);
    storyFile(picked).then(
      (made) => {
        if (!on) return;
        url = URL.createObjectURL(made.blob);
        setFile({ of: picked, ready: made, url });
      },
      (e: Error) => on && setBad(e.message === 'too-long' ? t('That video is too long. {s} seconds and {mb} MB at most.', { s: VIDEO_MAX_S, mb: VIDEO_MAX_MB }) : t('That didn’t work. Try another picture or video.')),
    );
    return () => {
      on = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [picked]);

  useEffect(() => void (film.current && playFilm(film.current)), [file]);

  const leave = () => {
    if (busy) return;
    if (texts.length) setAsking(true);
    else fadeOut(box.current, onClose);
  };
  useLayer(true, leave, box);

  /* ---------- Writing ---------- */

  /** Straight from the tap: a phone opens its keyboard for nothing else. */
  const write = (x?: Placed) => {
    flushSync(() => setWriting({ key: x?.key ?? null, t: x?.t ?? '', c: x?.c ?? texts.at(-1)?.c ?? COLOURS[0] }));
    field.current?.focus({ preventScroll: true });
    field.current?.setSelectionRange?.(field.current.value.length, field.current.value.length);
  };
  /** The keyboard has gone: the text is on the picture, or, with nothing in it, off it. */
  const written = () => {
    if (!writing) return;
    const { key, c } = writing;
    const words = writing.t.trim();
    setWriting(null);
    if (key != null) setTexts((all) => (words ? all.map((x) => (x.key === key ? { ...x, t: words, c } : x)) : all.filter((x) => x.key !== key)));
    // Each new one a line lower: it doesn't hide the one before.
    else if (words) setTexts((all) => [...all, { key: keys.current++, t: words, x: 0.5, y: round(0.5 + (all.length % 4) * 0.09), s: 1, c }]);
  };
  const stopWriting = () => (document.activeElement === field.current && field.current ? field.current.blur() : written());
  useLayer(!!writing, stopWriting);

  /* ---------- Fingers ---------- */

  const fingers = useRef(new Map<number, { x: number; y: number }>());
  /** The text under the first finger, as it was when the fingers came down and as it is now (a quick finger is gone before the screen is drawn anew). */
  const hand = useRef<{ from: Placed; now: Placed; x: number; y: number; apart: number; moved: boolean; over: boolean } | null>(null);
  const apart = () => {
    const [a, b] = [...fingers.current.values()];
    return b ? Math.hypot(a.x - b.x, a.y - b.y) || 1 : 0;
  };
  const middle = () => {
    const all = [...fingers.current.values()];
    return { x: all.reduce((n, p) => n + p.x, 0) / all.length, y: all.reduce((n, p) => n + p.y, 0) / all.length };
  };
  /** A finger came or went: on from here, without a jump. */
  const regrip = (from: Placed, moved: boolean) => void (hand.current = { from, now: from, ...middle(), apart: apart(), moved, over: false });
  const down = (e: PointerEvent<HTMLElement>) => {
    const on = (e.target as Element).closest<HTMLElement>('.snap-text');
    const held = fingers.current.size ? hand.current : null;
    const text = held?.now ?? (on && texts.find((x) => x.key === Number(on.getAttribute('data-key'))));
    if (fingers.current.size > 1 || !text || busy) return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    regrip(text, !!held?.moved);
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const h = hand.current;
    if (!h || !fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const at = middle();
    if (!h.moved && Math.hypot(at.x - h.x, at.y - h.y) < STILL && fingers.current.size < 2) return;
    // A mouse too keeps its text outside the picture, on the way to the bin (a finger does by itself).
    if (!h.moved) (e.target as Element).setPointerCapture(e.pointerId);
    h.moved = true;
    const room = stage.current!.getBoundingClientRect();
    const b = bin.current!.getBoundingClientRect();
    const over = fingers.current.size === 1 && at.x > b.left - 24 && at.x < b.right + 24 && at.y > b.top - 24;
    if (over && !h.over) buzz(15);
    h.over = over;
    setDrag({ key: h.from.key, over });
    // Not held at the edge yet: down to the bin it leaves the picture.
    h.now = { ...h.from, x: h.from.x + (at.x - h.x) / room.width, y: h.from.y + (at.y - h.y) / room.height, s: h.apart ? clamp((h.from.s * apart()) / h.apart, SMALL, BIG) : h.from.s };
    const now = h.now;
    setTexts((all) => all.map((x) => (x.key === now.key ? now : x)));
  };
  const up = (e: PointerEvent<HTMLElement>) => {
    const h = hand.current;
    if (!h || !fingers.current.delete(e.pointerId)) return;
    if (fingers.current.size) return regrip(h.now, h.moved);
    // (`moved` stays for the click that follows.)
    window.setTimeout(() => hand.current === h && (hand.current = null));
    if (!h.moved) return;
    if (h.over) sfx.pop();
    setTexts((all) => (h.over ? all.filter((x) => x.key !== h.now.key) : all.map((x) => (x.key === h.now.key ? { ...x, x: round(clamp(x.x, 0, 1)), y: round(clamp(x.y, 0, 1)), s: round(x.s) } : x))));
    setDrag(null);
  };

  const post = () => {
    if (!ready || busy) return;
    setBusy(true);
    setNote(null);
    postStory(
      ready.ready,
      texts.map(({ t, x, y, s, c }) => ({ t, x, y, s, c })),
    ).then(
      () => fadeOut(box.current, onPosted),
      (e) => (setNote(problem(e)), setBusy(false)),
    );
  };

  return (
    <Screen box={box} label={t('New story')} still>
      <div className="snap-room">
        <div ref={stage} className="snap-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {ready &&
            (ready.ready.video ? (
              <video className="snap-media" src={ready.url} playsInline loop preload="auto" ref={film} />
            ) : (
              <img className="snap-media" src={ready.url} alt="" draggable={false} />
            ))}
          {!ready && !bad && <span className="snap-wait" aria-hidden />}
          {bad && (
            <p className="snap-bad" role="alert">
              {bad}
            </p>
          )}
          {texts.map((x) => (
            <button
              key={x.key}
              type="button"
              data-key={x.key}
              className={`snap-text${writing?.key === x.key ? ' away' : ''}${drag?.key === x.key && drag.over ? ' over' : ''}`}
              style={placed(x)}
              onClick={() => !hand.current?.moved && !busy && write(x)}
            >
              {x.t}
            </button>
          ))}
        </div>
        <div className={`snap-tools${busy || drag || writing ? ' away' : ''}`}>
          <Tap className="snap-btn" ariaLabel={t('Close')} onClick={leave}>
            <CloseIcon />
          </Tap>
          {ready && texts.length < STORY_TEXTS && (
            <Tap className="snap-btn" ariaLabel={t('Add text')} onClick={() => write()}>
              Aa
            </Tap>
          )}
        </div>
        {note && (
          <p className="snap-note" role="alert">
            {note}
          </p>
        )}
      </div>
      <div className="snap-foot">
        <span ref={bin} className={`snap-bin${drag ? ' on' : ''}${drag?.over ? ' over' : ''}`} aria-hidden>
          <BinIcon />
        </span>
        <div className={drag ? 'away' : undefined}>
          {bad ? (
            <BigButton size="xl" onClick={onAgain}>
              {t('Choose another')}
            </BigButton>
          ) : (
            <BigButton size="xl" onClick={post} busy={!ready || busy}>
              {t('Post story')}
            </BigButton>
          )}
        </div>
      </div>
      {writing && (
        // A tap on a colour leaves the keyboard where it is; one beside everything puts it away.
        <div className="snap-write" onMouseDown={(e) => (e.target as Element).closest('button') && e.preventDefault()} onClick={(e) => !(e.target as Element).closest('button, textarea') && stopWriting()}>
          <div>
            <Tap className="snap-act" onClick={stopWriting}>
              {t('Done')}
            </Tap>
            <textarea
              ref={field}
              style={{ color: writing.c }}
              value={writing.t}
              maxLength={STORY_TEXT_MAX}
              aria-label={t('Add text')}
              enterKeyHint="done"
              autoComplete="off"
              onChange={(e) => setWriting({ ...writing, t: e.target.value })}
              onBlur={written}
            />
            <div className="snap-colours" role="group" aria-label={t('Colour')}>
              {COLOURS.map((c, i) => (
                <Tap key={c} className={c === writing.c ? 'on' : ''} style={{ background: c }} ariaLabel={t('Colour {n}', { n: i + 1 })} onClick={() => setWriting({ ...writing, c })}>
                  {null}
                </Tap>
              ))}
            </div>
          </div>
        </div>
      )}
      {asking && <Alert title={t('Throw this story away?')} text={t('It isn’t posted yet.')} action={t('Throw away')} onConfirm={() => fadeOut(box.current, onClose)} onCancel={() => setAsking(false)} />}
    </Screen>
  );
}
