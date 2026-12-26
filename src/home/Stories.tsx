import { useCallback, useEffect, useRef, useState } from 'react';
import Avatar from '../components/Avatar';
import { PlusIcon } from '../components/Icons';
import Tap from '../components/Tap';
import { t } from '../i18n';
import { navigate, paths } from '../lib/router';
import { cloudOn, keptUser } from '../net/cloud';
import { useProfile } from '../net/profile';
import { dropOldStories, joinedHandle, lastStories, markStorySeen, storyFeed, storyUrl, type Story, type StoryRing } from '../net/social';
import StoryEditor from './StoryEditor';
import StoryViewer from './StoryViewer';

/** Stories are among friends: they need an account with a friend code. */
const canPost = () => cloudOn && !!joinedHandle() && keptUser()?.is_anonymous === false;

/** Where to begin with someone: their first story not seen yet, else their first. */
const firstNew = (r: StoryRing) => Math.max(0, r.stories.findIndex((s) => !s.seen));

/** A picture loaded before it is looked at; of a video only its address, for it is big. */
const fetchAhead = (s?: Story) => s && void storyUrl(s.media).then((url) => (s.video ? undefined : (new Image().src = url)), () => undefined);

/**
 * The Stories widget: what friends posted in the last 24 hours, a ring each, green while there is
 * something new and grey once seen. You come first, with a plus. `on`: it is on the home screen.
 * Its windows are apart, for the home screen would take their taps for its own (useHomeEdit.ts).
 */
export function useStories(on: boolean) {
  const { profile } = useProfile();
  const [rings, setRings] = useState<StoryRing[]>(() => lastStories.get() ?? []);
  const [open, setOpen] = useState<{ ring: number; story: number } | null>(null);
  const [picked, setPicked] = useState<File | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const tidy = useRef(false);
  const looking = useRef(false);
  looking.current = !!open;

  const load = useCallback(async () => {
    if (!canPost()) return;
    const now = await storyFeed().catch(() => null);
    // Offline, the last ones stay; and so they do while someone looks at them, for the order can be another.
    if (!now || looking.current) return;
    setRings(now);
    // The first new one of the friends in sight is there before the tap.
    for (const r of now.filter((x) => !x.mine).slice(0, 3)) fetchAhead(r.stories[firstNew(r)]);
    if (tidy.current) return;
    tidy.current = true;
    void dropOldStories(now.find((r) => r.mine)?.stories.map((s) => s.media) ?? []).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!on) return;
    void load();
    // Back in the app after a while: the phone kept it as it was.
    const back = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [on, load]);

  const show = (ring: number, story: number) => {
    setOpen({ ring, story });
    const r = rings[ring];
    const s = r.stories[story];
    const after = rings[ring + 1];
    fetchAhead(r.stories[story + 1] ?? (after && after.stories[firstNew(after)]));
    if (r.mine || s.seen) return;
    // Grey here at once, the server follows.
    markStorySeen(s.id);
    const stories = r.stories.map((x) => (x === s ? { ...x, seen: true } : x));
    setRings(rings.map((x) => (x === r ? { ...r, stories, unseen: stories.some((y) => !y.seen) } : x)));
  };
  const go = (by: 1 | -1) => {
    if (!open) return;
    if (rings[open.ring].stories[open.story + by]) return show(open.ring, open.story + by);
    const r = rings[open.ring + by];
    show(open.ring + by, by > 0 ? firstNew(r) : r.stories.length - 1);
  };
  const write = () => (canPost() ? picker.current?.click() : navigate(paths.hub('friends')));
  const reading = open && rings[open.ring]?.stories[open.story] ? open : null;

  const mine = rings.findIndex((r) => r.mine);
  const friends = rings.map((r, i) => ({ r, i })).filter(({ r }) => !r.mine);

  return {
    widget: (
      <div className="widget w-story" role="group" aria-label={t('Stories')}>
        <span className="story-me">
          <Tap className={`story-friend${mine < 0 ? ' add' : ''}`} onClick={() => (mine < 0 ? write() : show(mine, 0))} ariaLabel={mine < 0 ? t('Add a story') : t('Your story')}>
            <Avatar name={profile.name} color={profile.color} photo={profile.photo} />
          </Tap>
          {mine < 0 ? (
            <span className="story-plus" aria-hidden>
              <PlusIcon />
            </span>
          ) : (
            <Tap className="story-plus" onClick={write} ariaLabel={t('Add a story')}>
              <PlusIcon />
            </Tap>
          )}
        </span>
        {[0, 1, 2].map((n) => {
          const f = friends[n];
          return f ? (
            <Tap key={f.r.handle} className={`story-friend${f.r.unseen ? ' unseen' : ''}`} onClick={() => show(f.i, firstNew(f.r))} ariaLabel={f.r.unseen ? t('{name}, new story', { name: f.r.name }) : t('{name}, story seen', { name: f.r.name })}>
              <Avatar name={f.r.name} color={f.r.color} />
            </Tap>
          ) : (
            <span key={n} className="story-none" aria-hidden />
          );
        })}
      </div>
    ),
    windows: (
      <>
        {/* The phone's own window: its pictures and videos, or the camera. */}
        <input
          ref={picker}
          type="file"
          accept="image/*,video/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) setPicked(file);
            // The same one can be picked again.
            e.target.value = '';
          }}
        />
        {picked && <StoryEditor picked={picked} onAgain={() => picker.current?.click()} onClose={() => setPicked(null)} onPosted={() => (setPicked(null), void load())} />}
        {reading && (
          <StoryViewer
            ring={rings[reading.ring]}
            index={reading.story}
            first={!reading.ring && !reading.story}
            last={reading.ring === rings.length - 1 && reading.story === rings[reading.ring].stories.length - 1}
            onGo={go}
            onClose={() => setOpen(null)}
            onChanged={() => (setOpen(null), void load())}
          />
        )}
      </>
    ),
  };
}
