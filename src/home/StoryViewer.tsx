import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Alert from '../components/Alert';
import Avatar from '../components/Avatar';
import { CloseIcon } from '../components/Icons';
import Tap from '../components/Tap';
import { getLang, t } from '../i18n';
import { fxSettings } from '../lib/fx';
import { useLayer } from '../lib/layers';
import { useTopTint } from '../lib/useTopTint';
import { CloudError } from '../net/cloud';
import { blockFriend, deleteStory, reportStory, storyUrl, type StoryRing, type StoryText } from '../net/social';

/** How long a picture shows; a video as long as it is. */
const SHOW_MS = 5000;
/** A finger that stays longer holds the story, it doesn't go on (ms), and how far down it closes it (px). */
const HOLD_MS = 250;
const PULL = 90;

/** "2 hr. ago" / "vor 2 Std." (A story lives for a day.) */
function ago(at: number) {
  const min = Math.min(0, Math.round((at - Date.now()) / 60_000));
  const rtf = new Intl.RelativeTimeFormat(getLang(), { numeric: 'auto', style: 'short' });
  return min > -60 ? rtf.format(min, 'minute') : rtf.format(Math.round(min / 60), 'hour');
}

export const problem = (e: unknown) =>
  e instanceof CloudError && e.kind === 'offline'
    ? t('You’re offline. Stories need a connection.')
    : e instanceof CloudError && e.kind === 'too-big'
      ? t('That’s the limit for now. Try again tomorrow, or remove some first.')
      : t('That didn’t work. Try again in a moment.');

/** Plays a video with the app's sound setting; where only a tap may start sound, silent. */
export function playFilm(v: HTMLVideoElement) {
  v.muted = !fxSettings.sound;
  v.play()?.catch((e: Error) => {
    if (e.name !== 'NotAllowedError') return;
    v.muted = true;
    v.play().catch(() => undefined);
  });
}

/** Where a text stands on the picture, the same on every phone: the stage is always 9:16. */
export const placed = (x: StoryText): CSSProperties => ({ left: `${x.x * 100}%`, top: `${x.y * 100}%`, color: x.c, transform: `translate(-50%, -50%) scale(${x.s})` });

/** Goes, over what lies under it, then `then`. */
export function fadeOut(el: HTMLElement | null, then: () => void) {
  if (!el) return then();
  void el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' }).finished.then(then, () => undefined);
}

/** A whole black screen with the picture on it, over the home screen. */
export function Screen({ box, label, still, children }: { box: React.RefObject<HTMLDivElement | null>; label: string; still?: boolean; children: ReactNode }) {
  useTopTint(box);
  return createPortal(
    <div ref={box} className="snap" role="dialog" aria-modal aria-label={label} data-still={still || undefined}>
      {children}
    </div>,
    document.body,
  );
}

/**
 * Friends' stories, one after the other, full screen: a tap on the right goes on, on the left back, a
 * finger that stays holds it, pulled down it closes. The bar on top runs while the picture shows and
 * goes on by itself at its end.
 */
export default function StoryViewer({ ring, index, last, first, onGo, onClose, onChanged }: { ring: StoryRing; index: number; last: boolean; first: boolean; onGo: (by: 1 | -1) => void; onClose: () => void; onChanged: () => void }) {
  const story = ring.stories[index];
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const run = useRef<Animation | null>(null);
  const [got, setGot] = useState<{ id: string; url?: string; bad?: string }>();
  const [loaded, setLoaded] = useState('');
  const [held, setHeld] = useState(false);
  const [ask, setAsk] = useState<{ title: string; text: string; action: string; run: () => Promise<unknown>; then: () => void } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const url = got?.id === story.id ? got.url : undefined;
  const stop = held || !!ask;

  const leave = () => fadeOut(box.current, onClose);
  useLayer(true, leave, box);
  const next = () => (last ? leave() : onGo(1));
  const back = () => {
    if (!first) return onGo(-1);
    // Nothing before it: from its beginning.
    if (run.current) run.current.currentTime = 0;
    if (film.current) film.current.currentTime = 0;
  };
  const latest = useRef(next);
  latest.current = next;

  useEffect(() => {
    let on = true;
    setNote(null);
    storyUrl(story.media).then(
      (to) => on && setGot({ id: story.id, url: to }),
      (e) => on && setGot({ id: story.id, bad: problem(e) }),
    );
    const a = bar.current!.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: SHOW_MS, fill: 'both' });
    a.pause();
    // (A video says itself when it is over.)
    if (!story.video) a.onfinish = () => latest.current();
    run.current = a;
    return () => {
      on = false;
      a.cancel();
    };
  }, [story]);

  useEffect(() => {
    const v = film.current;
    if (v && url) {
      if (stop) v.pause();
      else playFilm(v);
    } else if (stop || loaded !== story.id) run.current?.pause();
    else run.current?.play();
  }, [stop, url, loaded, story]);

  // The app put away: it waits there.
  useEffect(() => {
    const seen = () => setHeld(document.visibilityState !== 'visible');
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, []);

  const finger = useRef<{ x: number; y: number; at: number } | null>(null);
  const long = useRef(false);
  const down = (e: PointerEvent) => {
    finger.current = { x: e.clientX, y: e.clientY, at: performance.now() };
    long.current = false;
    setHeld(true);
  };
  const move = (e: PointerEvent) => {
    const dy = finger.current ? e.clientY - finger.current.y : 0;
    if (dy > 10) stage.current!.style.transform = `translateY(${Math.round(dy)}px)`;
  };
  const up = (e: PointerEvent) => {
    const f = finger.current;
    if (!f) return;
    finger.current = null;
    setHeld(false);
    const dy = e.clientY - f.y;
    long.current = performance.now() - f.at > HOLD_MS || Math.hypot(e.clientX - f.x, dy) > 10;
    if (dy > PULL && dy > Math.abs(e.clientX - f.x)) return leave();
    stage.current!.style.transform = '';
  };
  /** A tap, not the end of holding it. */
  const tapped = (go: () => void) => () => {
    if (!long.current) go();
    long.current = false;
  };

  const askBlock = () =>
    setAsk({
      title: t('Thanks. We’ll look at it.'),
      text: t('Block {name} too? You won’t see each other any more.', { name: ring.name }),
      action: t('Block {name}', { name: ring.name }),
      run: () => blockFriend(ring.handle),
      then: onChanged,
    });
  const answer = () => {
    if (!ask) return;
    setAsk(null);
    setNote(null);
    ask.run().then(ask.then, (e) => setNote(problem(e)));
  };

  return (
    <Screen box={box} label={ring.mine ? t('Your story') : ring.name}>
      <div className="snap-room">
        <div ref={stage} className="snap-stage">
          {url &&
            (story.video ? (
              <video
                key={story.id}
                ref={film}
                className="snap-media"
                src={url}
                playsInline
                preload="auto"
                onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && run.current?.effect?.updateTiming({ duration: e.currentTarget.duration * 1000 })}
                onPlaying={() => (setLoaded(story.id), run.current?.play())}
                onWaiting={() => run.current?.pause()}
                onPause={() => run.current?.pause()}
                onEnded={() => latest.current()}
                onError={() => setGot({ id: story.id, bad: problem(null) })}
              />
            ) : (
              <img key={story.id} className="snap-media" src={url} alt="" draggable={false} onLoad={() => setLoaded(story.id)} onError={() => setGot({ id: story.id, bad: problem(null) })} />
            ))}
          {!got?.bad && loaded !== story.id && <span key={`wait ${story.id}`} className="snap-wait" aria-hidden />}
          {got?.id === story.id && got.bad && (
            <p className="snap-bad" role="alert">
              {got.bad}
            </p>
          )}
          {story.texts.map((x, i) => (
            <span key={`${story.id} ${i}`} className="snap-text" style={placed(x)}>
              {x.t}
            </span>
          ))}
          <div className="snap-zones" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            <button type="button" aria-label={t('Back')} onClick={tapped(back)} />
            <button type="button" aria-label={t('Next')} onClick={tapped(next)} />
          </div>
          <div className="snap-head">
            <div className="snap-bars" aria-hidden>
              {ring.stories.map((s, i) => (
                <span key={s.id} className={i < index ? 'on' : undefined}>
                  <i ref={i === index ? bar : undefined} />
                </span>
              ))}
            </div>
            <span className="snap-face">
              <Avatar name={ring.name} color={ring.color} />
            </span>
            <span className="snap-who">
              <strong>{ring.mine ? t('Your story') : ring.name}</strong>
              <span role="status">{note ?? ago(story.at)}</span>
            </span>
            <Tap
              className="snap-act"
              onClick={() =>
                setAsk(
                  ring.mine
                    ? { title: t('Delete this story?'), text: t('It’s gone for your friends too.'), action: t('Delete story'), run: () => deleteStory(story), then: onChanged }
                    : { title: t('Report this story?'), text: t('We look at it, and take it down if it breaks the rules.'), action: t('Report story'), run: () => reportStory(story.id, 'reported'), then: askBlock },
                )
              }
            >
              {ring.mine ? t('Delete') : t('Report')}
            </Tap>
            <Tap className="snap-btn" ariaLabel={t('Close')} onClick={leave}>
              <CloseIcon />
            </Tap>
          </div>
        </div>
      </div>
      {ask && <Alert title={ask.title} text={ask.text} action={ask.action} onConfirm={answer} onCancel={() => setAsk(null)} />}
    </Screen>
  );
}
