import { useCallback, useEffect, useState } from 'react';
import Avatar from '../components/Avatar';
import BigButton from '../components/BigButton';
import Sheet from '../components/Sheet';
import { SkeletonAvatar } from '../components/Skeleton';
import { GameGlyph } from '../home/AppIcon';
import { findGame } from '../games/registry';
import { getLang, t } from '../i18n';
import { recentGames } from '../lib/recent';
import { CloudError } from '../net/cloud';
import { blockFriend, deleteStory, markStorySeen, postStory, reportStory, storyFeed, STORY_MAX, type StoryRing } from '../net/social';

/** "2 h ago" / "vor 2 Std." */
export function ago(at: number, now = Date.now()) {
  const rtf = new Intl.RelativeTimeFormat(getLang(), { numeric: 'auto', style: 'short' });
  const min = Math.round((at - now) / 60_000);
  if (Math.abs(min) < 60) return rtf.format(min, 'minute');
  const h = Math.round(min / 60);
  if (Math.abs(h) < 24) return rtf.format(h, 'hour');
  return rtf.format(Math.round(h / 24), 'day');
}

const problem = (e: unknown) =>
  e instanceof CloudError && e.kind === 'offline'
    ? t('You’re offline. Stories need a connection.')
    : e instanceof CloudError && e.kind === 'too-big'
      ? t('That’s the limit for now. Try again tomorrow, or remove some first.')
      : t('That didn’t work. Try again in a moment.');

/**
 * Stories (P4-F): your friends' short notes for 24 hours, as a row of rings. Green: something you
 * haven't seen. Grey: all seen. Yours come first, with a way to add one. Text and a game only.
 */
export default function Stories() {
  const [rings, setRings] = useState<StoryRing[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ ring: number; story: number } | null>(null);
  const [writing, setWriting] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRings(await storyFeed());
    } catch (e) {
      setError(problem(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const mine = rings?.find((r) => r.mine);
  const showing = open && rings?.[open.ring]?.stories[open.story] ? { ring: rings[open.ring], story: rings[open.ring].stories[open.story] } : null;

  // Seen once it's on screen; the ring turns grey here at once, the server follows.
  useEffect(() => {
    if (!showing || showing.ring.mine || showing.story.seen) return;
    markStorySeen(showing.story.id);
    setRings((rs) =>
      rs?.map((r) => {
        if (r !== showing.ring) return r;
        const stories = r.stories.map((s) => (s.id === showing.story.id ? { ...s, seen: true } : s));
        return { ...r, stories, unseen: stories.some((s) => !s.seen) };
      }) ?? null,
    );
  }, [showing?.story.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** On to the next story, the next person's first unseen one, or closed. */
  const next = () => {
    if (!open || !rings) return;
    if (open.story + 1 < rings[open.ring].stories.length) return setOpen({ ...open, story: open.story + 1 });
    const ring = open.ring + 1;
    setOpen(ring < rings.length ? { ring, story: Math.max(0, rings[ring].stories.findIndex((s) => !s.seen)) } : null);
  };
  const openRing = (i: number) => rings && setOpen({ ring: i, story: Math.max(0, rings[i].stories.findIndex((s) => !s.seen)) });

  return (
    <section className="section hub-section">
      <h2 className="section-title">{t('Stories')}</h2>
      {error ? (
        <>
          <p className="notice bad">{error}</p>
          <BigButton variant="light" onClick={() => void load()}>
            {t('Try again')}
          </BigButton>
        </>
      ) : !rings ? (
        <ul className="hub-story-row" aria-busy="true" aria-label={t('Loading')}>
          {[0, 1, 2, 3].map((i) => (
            <li key={i}>
              <SkeletonAvatar size="60px" />
            </li>
          ))}
        </ul>
      ) : (
        <>
          <ul className="hub-story-row">
            <li>
              <button type="button" className={`hub-story-ring${mine ? (mine.unseen ? ' unseen' : ' seen') : ' add'}`} onClick={() => (mine ? openRing(rings.indexOf(mine)) : setWriting(true))} aria-label={mine ? t('Your story') : t('Add a story')}>
                {mine ? <Avatar name={mine.name} color={mine.color} /> : <span className="hub-story-plus" aria-hidden="true">+</span>}
              </button>
              <span className="hub-story-name">{t('You')}</span>
              {mine && (
                <button type="button" className="hub-story-add" onClick={() => setWriting(true)} aria-label={t('Add a story')}>
                  +
                </button>
              )}
            </li>
            {rings.map((r, i) =>
              r.mine ? null : (
                <li key={r.handle}>
                  <button type="button" className={`hub-story-ring ${r.unseen ? 'unseen' : 'seen'}`} onClick={() => openRing(i)} aria-label={r.unseen ? t('{name}, new story', { name: r.name }) : t('{name}, story seen', { name: r.name })}>
                    <Avatar name={r.name} color={r.color} />
                  </button>
                  <span className="hub-story-name">{r.name}</span>
                </li>
              ),
            )}
          </ul>
          {rings.every((r) => r.mine) && <p className="fine-print">{t('No stories from friends right now. They last 24 hours.')}</p>}
        </>
      )}

      <Sheet open={!!showing} onClose={() => setOpen(null)} title={showing ? (showing.ring.mine ? t('Your story') : showing.ring.name) : ''} closeLabel={t('Done')}>
        {showing && <Viewer key={showing.story.id} ring={showing.ring} index={open!.story} onNext={next} onChanged={() => (setOpen(null), void load())} />}
      </Sheet>
      <Sheet open={writing} onClose={() => setWriting(false)} title={t('New story')} closeLabel={t('Cancel')}>
        {writing && <Composer onDone={() => (setWriting(false), void load())} />}
      </Sheet>
    </section>
  );
}

function Viewer({ ring, index, onNext, onChanged }: { ring: StoryRing; index: number; onNext: () => void; onChanged: () => void }) {
  const story = ring.stories[index];
  const game = story.game ? findGame(story.game) : undefined;
  const [step, setStep] = useState<'idle' | 'confirm-report' | 'reported' | 'confirm-delete'>('idle');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, after: () => void) => {
    setBusy(true);
    setNote(null);
    try {
      await fn();
      after();
    } catch (e) {
      setNote(problem(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hub-sheet hub-story-view">
      {ring.stories.length > 1 && (
        <div className="hub-story-steps" aria-hidden="true">
          {ring.stories.map((s, i) => (
            <span key={s.id} className={i <= index ? 'on' : undefined} />
          ))}
        </div>
      )}
      <p className="hub-story-body">{story.body}</p>
      <p className="setting-hint">
        {game && (
          <span className="gn-glyph" aria-hidden="true">
            <GameGlyph game={game} />
          </span>
        )}
        {game ? t('{game}, {when}', { game: t(game.name), when: ago(story.at) }) : ago(story.at)}
      </p>
      {note && <p className="notice bad">{note}</p>}
      {step === 'reported' && (
        <p className="notice" role="status">
          {t('Thanks. We’ll look at it.')}
        </p>
      )}
      <div className="gn-actions">
        <button type="button" className="chip on" onClick={onNext}>
          {t('Next')}
        </button>
        {ring.mine ? (
          <button type="button" className="chip chip-remove" disabled={busy} onClick={() => (step === 'confirm-delete' ? void run(() => deleteStory(story.id), onChanged) : setStep('confirm-delete'))}>
            {step === 'confirm-delete' ? t('Tap again to delete') : t('Delete')}
          </button>
        ) : step === 'reported' ? (
          <button type="button" className="chip chip-remove" disabled={busy} onClick={() => void run(() => blockFriend(ring.handle), onChanged)}>
            {t('Block {name}', { name: ring.name })}
          </button>
        ) : (
          <button type="button" className="chip chip-remove" disabled={busy} onClick={() => (step === 'confirm-report' ? void run(() => reportStory(story.id, 'reported'), () => setStep('reported')) : setStep('confirm-report'))}>
            {step === 'confirm-report' ? t('Tap again to report') : t('Report')}
          </button>
        )}
      </div>
    </div>
  );
}

function Composer({ onDone }: { onDone: () => void }) {
  const [body, setBody] = useState('');
  const [game, setGame] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const games = recentGames()
    .map((id) => findGame(id))
    .filter((g) => !!g)
    .slice(0, 5);
  const ok = body.trim().length > 0 && body.trim().length <= STORY_MAX;
  return (
    <form
      className="hub-sheet hub-story-compose"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok || busy) return;
        setBusy(true);
        setNote(null);
        postStory(body, game).then(onDone, (err) => {
          setNote(problem(err));
          setBusy(false);
        });
      }}
    >
      <label className="setting-hint" htmlFor="story-text">
        {t('Friends see it for 24 hours.')}
      </label>
      <textarea id="story-text" className="friends-input hub-story-input" value={body} maxLength={STORY_MAX} rows={3} onChange={(e) => setBody(e.target.value)} placeholder={t('What’s up tonight?')} enterKeyHint="send" />
      <p className="fine-print" aria-live="polite">
        {t('{n} left', { n: STORY_MAX - body.length })}
      </p>
      {games.length > 0 && (
        <div className="chips" role="radiogroup" aria-label={t('About a game (optional)')}>
          {games.map((g) => (
            <button key={g.id} type="button" role="radio" aria-checked={game === g.id} className={`chip${game === g.id ? ' on' : ''}`} onClick={() => setGame(game === g.id ? null : g.id)}>
              {t(g.name)}
            </button>
          ))}
        </div>
      )}
      {note && <p className="notice bad">{note}</p>}
      <BigButton type="submit" busy={busy} disabled={!ok}>
        {t('Post story')}
      </BigButton>
    </form>
  );
}
