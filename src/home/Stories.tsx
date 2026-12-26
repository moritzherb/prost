import { useCallback, useEffect, useState } from 'react';
import Alert from '../components/Alert';
import Avatar from '../components/Avatar';
import BigButton from '../components/BigButton';
import { PlusIcon } from '../components/Icons';
import Sheet from '../components/Sheet';
import Tap from '../components/Tap';
import { findGame } from '../games/registry';
import { getLang, t } from '../i18n';
import { recentGames } from '../lib/recent';
import { navigate, paths } from '../lib/router';
import { cloudOn, CloudError, keptUser } from '../net/cloud';
import { useProfile } from '../net/profile';
import { blockFriend, deleteStory, joinedHandle, lastStories, markStorySeen, postStory, reportStory, STORY_MAX, storyFeed, type StoryRing } from '../net/social';
import { GameGlyph } from './AppIcon';

/** "2 hr. ago" / "vor 2 Std." (A story lives for a day.) */
function ago(at: number) {
  const min = Math.min(0, Math.round((at - Date.now()) / 60_000));
  const rtf = new Intl.RelativeTimeFormat(getLang(), { numeric: 'auto', style: 'short' });
  return min > -60 ? rtf.format(min, 'minute') : rtf.format(Math.round(min / 60), 'hour');
}

const problem = (e: unknown) =>
  e instanceof CloudError && e.kind === 'offline'
    ? t('You’re offline. Stories need a connection.')
    : e instanceof CloudError && e.kind === 'too-big'
      ? t('That’s the limit for now. Try again tomorrow, or remove some first.')
      : t('That didn’t work. Try again in a moment.');

/** Stories are among friends: they need an account with a friend code. */
const canPost = () => cloudOn && !!joinedHandle() && keptUser()?.is_anonymous === false;

/** Where to begin with someone: their first story not seen yet, else their first. */
const firstNew = (r: StoryRing) => Math.max(0, r.stories.findIndex((s) => !s.seen));

/**
 * The Stories widget: what friends posted in the last 24 hours, a ring each, green while there is
 * something new and grey once seen. You come first, with a plus. `on`: it is on the home screen.
 * Its windows are apart, for the home screen would take their taps for its own (useHomeEdit.ts).
 */
export function useStories(on: boolean) {
  const { profile } = useProfile();
  const [rings, setRings] = useState<StoryRing[]>(() => lastStories.get() ?? []);
  const [open, setOpen] = useState<{ ring: number; story: number } | null>(null);
  const [writing, setWriting] = useState(false);

  const load = useCallback(async () => {
    // Offline, the last ones stay.
    if (canPost()) await storyFeed().then(setRings, () => undefined);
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
    if (r.mine || s.seen) return;
    // Grey here at once, the server follows.
    markStorySeen(s.id);
    const stories = r.stories.map((x) => (x === s ? { ...x, seen: true } : x));
    setRings(rings.map((x) => (x === r ? { ...r, stories, unseen: stories.some((y) => !y.seen) } : x)));
  };
  const showing = open && rings[open.ring]?.stories[open.story] ? { ring: rings[open.ring], index: open.story } : null;
  const last = !!showing && showing.index + 1 >= showing.ring.stories.length && open!.ring + 1 >= rings.length;
  const next = () => {
    if (!open || last) return setOpen(null);
    if (open.story + 1 < rings[open.ring].stories.length) return show(open.ring, open.story + 1);
    show(open.ring + 1, firstNew(rings[open.ring + 1]));
  };
  const write = () => (canPost() ? setWriting(true) : navigate(paths.hub('friends')));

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
        <Viewer showing={showing} last={last} onNext={next} onClose={() => setOpen(null)} onChanged={() => (setOpen(null), void load())} />
        <Composer open={writing} onClose={() => setWriting(false)} onPosted={() => (setWriting(false), void load())} />
      </>
    ),
  };
}

/** One story, with one button to go on: to the next one, the next friend's, and out after the last. */
function Viewer({ showing, last, onNext, onClose, onChanged }: { showing: { ring: StoryRing; index: number } | null; last: boolean; onNext: () => void; onClose: () => void; onChanged: () => void }) {
  const [ask, setAsk] = useState<{ title: string; text: string; action: string; run: () => Promise<unknown>; then: () => void } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const ring = showing?.ring;
  const story = ring?.stories[showing!.index];
  const game = story?.game ? findGame(story.game) : undefined;

  const askBlock = () =>
    setAsk({
      title: t('Thanks. We’ll look at it.'),
      text: t('Block {name} too? You won’t see each other any more.', { name: ring!.name }),
      action: t('Block {name}', { name: ring!.name }),
      run: () => blockFriend(ring!.handle),
      then: onChanged,
    });
  const answer = () => {
    if (!ask) return;
    setAsk(null);
    setNote(null);
    ask.run().then(ask.then, (e) => setNote(problem(e)));
  };

  return (
    <>
      <Sheet
        open={!!story}
        onClose={onClose}
        title={ring?.mine ? t('Your story') : ring?.name}
        closeLabel={null}
        action={<BigButton onClick={onNext}>{last ? t('Done') : t('Next')}</BigButton>}
      >
        {ring && story && (
          <div className="story-read">
            <div className="story-steps" aria-hidden>
              {ring.stories.length > 1 && ring.stories.map((s, i) => <span key={s.id} className={i <= showing!.index ? 'on' : undefined} />)}
            </div>
            <p className="story-words">{story.body}</p>
            <div className="story-foot">
              {game && (
                <span className="story-game" aria-hidden>
                  <GameGlyph game={game} />
                </span>
              )}
              <span className="story-when" role="status">
                {note ?? (game ? t('{game}, {when}', { game: t(game.name), when: ago(story.at) }) : ago(story.at))}
              </span>
              <Tap
                className="chip"
                onClick={() =>
                  setAsk(
                    ring.mine
                      ? { title: t('Delete this story?'), text: t('It’s gone for your friends too.'), action: t('Delete story'), run: () => deleteStory(story.id), then: onChanged }
                      : { title: t('Report this story?'), text: t('We look at it, and take it down if it breaks the rules.'), action: t('Report story'), run: () => reportStory(story.id, 'reported'), then: askBlock },
                  )
                }
              >
                {ring.mine ? t('Delete') : t('Report')}
              </Tap>
            </div>
          </div>
        )}
      </Sheet>
      {ask && <Alert title={ask.title} text={ask.text} action={ask.action} onConfirm={answer} onCancel={() => setAsk(null)} />}
    </>
  );
}

/** Writing one: the field on top, where no keyboard comes, and nothing here moves for it (`data-still`). */
function Composer({ open, onClose, onPosted }: { open: boolean; onClose: () => void; onPosted: () => void }) {
  const [body, setBody] = useState('');
  const [game, setGame] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const games = recentGames().map(findGame).filter((g) => !!g).slice(0, 5);
  const left = STORY_MAX - body.length;
  const post = () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    setNote(null);
    postStory(body, game)
      .then(
        () => {
          setBody('');
          setGame(null);
          onPosted();
        },
        (e) => setNote(problem(e)),
      )
      .finally(() => setBusy(false));
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('New story')}
      closeLabel={t('Cancel')}
      still
      action={
        <BigButton onClick={post} busy={busy} disabled={!body.trim()}>
          {t('Post story')}
        </BigButton>
      }
    >
      <div className="story-compose" data-still>
        <textarea className="friends-input story-input" value={body} maxLength={STORY_MAX} rows={4} onChange={(e) => setBody(e.target.value)} placeholder={t('What’s up tonight?')} aria-label={t('New story')} enterKeyHint="done" />
        <span className="story-line" aria-live="polite">
          {note ?? (left <= 20 ? t('{n} left', { n: left }) : t('Friends see it for 24 hours.'))}
        </span>
        {games.length > 0 && (
          <div className="chips" role="group" aria-label={t('About a game (optional)')}>
            {games.map((g) => (
              <Tap key={g.id} className={`chip${game === g.id ? ' active' : ''}`} onClick={() => setGame(game === g.id ? null : g.id)}>
                {t(g.name)}
              </Tap>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}
