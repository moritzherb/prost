import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Avatar from '../components/Avatar';
import BigButton from '../components/BigButton';
import Sheet from '../components/Sheet';
import { Skeleton, SkeletonCard, SkeletonGroup, SkeletonList, SkeletonRow } from '../components/Skeleton';
import { GameGlyph } from '../home/AppIcon';
import { findGame } from '../games/registry';
import { t } from '../i18n';
import { useShareNote } from '../lib/share';
import { loadStats } from '../lib/stats';
import { captchaProblem } from '../components/CloudBits';
import { CloudError } from '../net/cloud';
import { refreshAccount, useAccount } from '../net/account';
import { navigate, paths } from '../lib/router';
import { useProfile } from '../net/profile';
import {
  addFriendTyped,
  addTarget,
  answerFriend,
  blockFriend,
  createGroup,
  deleteGroup,
  feed,
  friendsBoard,
  groupBoard,
  handleText,
  headToHead,
  joinGroup,
  joinSocial,
  leaveGroup,
  listFriends,
  myGroups,
  profileStats,
  publishStats,
  ranked,
  removeFriend,
  setOnline,
  setPrivacy,
  socialMe,
  unblockFriend,
  type Activity,
  type BoardRow,
  type Friend,
  type Group,
  type SocialMe,
  type VerifiedStats,
} from '../net/social';
import { VerifiedTiles } from './VerifiedStats';
import Stories, { ago } from './Stories';
import { useFeature } from '../premium/catalog';
import { HubRow, HubSection, Switch } from './HubPage';

/** An answer to show as it is (a wrong code, a full group): the action didn't happen. */
class Answer extends Error {}

/** What went wrong, in words. */
const problem = (e: unknown) =>
  e instanceof Answer
    ? e.message
    : e instanceof CloudError && e.kind === 'offline'
    ? t('You’re offline. Friends and groups need a connection; playing doesn’t.')
    : e instanceof CloudError && e.kind === 'account'
    ? t('Friends and stories need an account. Make one in Settings, it’s free.')
    : e instanceof CloudError && e.kind === 'too-big'
      ? t('That’s the limit for now. Try again tomorrow, or remove some first.')
      : (captchaProblem(e) ?? t('That didn’t work. Try again in a moment.'));

/** Sends a code on; where it lands on the clipboard instead, the chip says so for a moment. */
function ShareChip({ label, text }: { label: string; text: string }) {
  const [note, share] = useShareNote();
  return (
    <button type="button" className="chip" onClick={() => void share({ text })}>
      <span key={note ?? 'share'} className="swap-in" aria-live="polite">
        {note === 'copied' ? t('Copied') : note === 'failed' ? t('Couldn’t copy') : label}
      </span>
    </button>
  );
}

/** A leaderboard that didn't load: the server's own Premium check says no, or the usual. */
const boardProblem = (e: unknown) => (e instanceof CloudError && e.kind === 'premium' ? t('Your Premium isn’t confirmed by the server yet. Try Restore purchases.') : problem(e));

/** One line of the feed, written by the app (the server stores no text). */
function activityText(a: Activity) {
  const game = a.game && findGame(a.game) ? t(findGame(a.game)!.name) : '';
  const who = a.mine ? t('You') : a.name;
  switch (a.kind) {
    case 'result':
      return t('{who} finished {game}', { who, game });
    case 'record':
      return t('{who} set a new record in {game}', { who, game });
    case 'challenge':
      return t('{who} played today’s challenge in {game}', { who, game });
    case 'game-night':
      return t('{who} played a game night of {n} games', { who, n: a.value ?? 0 });
    case 'design':
      return t('{who} picked a new design', { who });
  }
}

function Face({ name, color }: { name: string; color: string }) {
  return (
    <span className="friends-face">
      <Avatar name={name} color={color} />
    </span>
  );
}

/**
 * Friends on the server (spec §8): your friend code, adding by theirs, requests, groups, the feed,
 * privacy and (Premium) the leaderboards. Joining is the user's choice; free throughout but the boards.
 */
export default function Social() {
  const { profile } = useProfile();
  const [me, setMe] = useState<SocialMe | null | undefined>(undefined);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const published = useRef(false);
  const account = useAccount();
  // Friends and stories are for accounts; a guest keeps the local crew and groups.
  const guest = !account.permanent;

  const refresh = useCallback(async () => {
    setError(null);
    try {
      // Who this phone is, before the lists (it never makes a user).
      await refreshAccount().catch(() => undefined);
      let mine = await socialMe();
      // The profile's name or colour changed on this phone since: the friends see the new one.
      if (mine && (mine.name !== profile.name.trim() || mine.color !== profile.color.toLowerCase()) && profile.name.trim()) {
        await joinSocial(profile.name, profile.color);
        mine = { ...mine, name: profile.name.trim(), color: profile.color.toLowerCase() };
      }
      setMe(mine);
      if (!mine) return;
      const [f, g, a] = await Promise.all([listFriends(), myGroups(), feed()]);
      setFriends(f);
      setGroups(g);
      setActivity(a);
      // Once per visit to the screen: the counts only change by playing.
      if (!published.current) {
        published.current = true;
        void publishStats(loadStats().played).catch(() => undefined);
      }
    } catch (e) {
      // A failed first load stays unloaded: "get a code" would be wrong for someone who has one.
      setError(problem(e));
    }
  }, [profile.name, profile.color]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Run a change, then show the lists as the server has them now. True: it worked. */
  const act: Act = async (fn, done) => {
    if (busy) return false;
    setBusy(true);
    setNote(null);
    try {
      await fn();
      if (done) setNote(done);
      await refresh();
      return true;
    } catch (e) {
      setNote(problem(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (me === undefined) {
    if (!error)
      return (
        <SkeletonGroup>
          <SkeletonCard>
            <Skeleton width="40%" height="1.5em" />
          </SkeletonCard>
          <SkeletonRow />
          <SkeletonRow />
        </SkeletonGroup>
      );
    return (
      <>
        <p className="notice bad">{error}</p>
        <BigButton variant="light" busy={busy} onClick={() => void act(async () => undefined)}>
          {t('Try again')}
        </BigButton>
      </>
    );
  }

  if (!me) {
    return (
      <HubSection title={t('Your friend code')}>
        <div className="hub-card">
          <p className="setting-hint">{t('Friends add you with your code. They see your name, your colour and which games you finish; you can turn that off. Nothing else leaves this phone.')}</p>
          {error && <p className="notice bad">{error}</p>}
          <BigButton busy={busy} disabled={!profile.name.trim()} onClick={() => void act(() => joinSocial(profile.name, profile.color))}>
            {t('Get my friend code')}
          </BigButton>
          {!profile.name.trim() && <p className="fine-print">{t('Put your name in My Profile first.')}</p>}
        </div>
      </HubSection>
    );
  }

  const by = (s: Friend['state']) => friends.filter((f) => f.state === s);
  return (
    <>
      {error && <p className="notice bad">{error}</p>}
      {note && (
        <p className="notice" role="status">
          {note}
        </p>
      )}
      <section className="section hub-section">
        <h2 className="section-title">{guest ? t('Friends') : t('Your friend code')}</h2>
        {!guest && <div className="friends-code">
          <strong>{handleText(me.handle)}</strong>
          <ShareChip label={t('Share my code')} text={t('Add me on prost {code}', { code: handleText(me.handle) })} />
        </div>}
        {me.username && <p className="setting-hint">{t('Or your username: @{name}', { name: me.username })}</p>}
        {guest ? (
          <AccountNeeded />
        ) : (
          <AddFriend busy={busy} onAdd={(typed) => act(async () => {
            const r = await addFriendTyped(typed);
            if (r === 'not-found') throw new Answer(t('No one with that code or username.'));
            setNote(r === 'friends' ? t('You’re friends now.') : t('Asked. You’re friends once they say yes.'));
          })} />
        )}
      </section>

      {!guest && <Stories />}

      {by('incoming').length > 0 && (
        <HubSection title={t('Friend requests')}>
          {by('incoming').map((f) => (
            <PersonRow key={f.handle} f={f}>
              {!guest && (
                <button type="button" className="chip on" disabled={busy} onClick={() => void act(() => answerFriend(f.handle, true))}>
                  {t('Accept')}
                </button>
              )}
              <button type="button" className="chip" disabled={busy} onClick={() => void act(() => answerFriend(f.handle, false))}>
                {t('Decline')}
              </button>
            </PersonRow>
          ))}
        </HubSection>
      )}

      <FriendList friends={by('friend')} busy={busy} act={act} />

      {by('outgoing').length > 0 && (
        <HubSection title={t('Waiting for an answer')}>
          {by('outgoing').map((f) => (
            <PersonRow key={f.handle} f={f}>
              <button type="button" className="chip" disabled={busy} onClick={() => void act(() => removeFriend(f.handle))}>
                {t('Cancel')}
              </button>
            </PersonRow>
          ))}
        </HubSection>
      )}

      <Groups groups={groups} busy={busy} act={act} />

      <HubSection title={t('Activity')} note={t('Games finished by you, your friends and your groups, the last two weeks.')}>
        {activity.length ? (
          activity.map((a, i) => (
            <div key={`${a.at}-${i}`} className="setting-row">
              <Face name={a.name} color={a.color} />
              <span className="setting-text">
                <span className="setting-label">{activityText(a)}</span>
                <span className="setting-hint">{ago(a.at)}</span>
              </span>
              {a.game && findGame(a.game) && (
                <span className="setting-emoji" aria-hidden="true">
                  <GameGlyph game={findGame(a.game)!} />
                </span>
              )}
            </div>
          ))
        ) : (
          <div className="setting-row">
            <span className="setting-text">
              <span className="setting-hint">{t('Nothing yet. Finished games show up here.')}</span>
            </span>
          </div>
        )}
      </HubSection>

      <HubSection title={t('Privacy')}>
        <Switch label={t('Share my activity')} hint={t('Friends and groups see the games you finish')} on={me.showActivity} disabled={busy} onToggle={() => void act(() => setPrivacy(!me.showActivity, null))} />
        <Switch label={t('Share my stats')} hint={t('Friends and groups see how often you played each game')} on={me.showStats} disabled={busy} onToggle={() => void act(() => setPrivacy(null, !me.showStats))} />
        <Switch label={t('Show when I’m active')} hint={t('Friends see “Active now” while the app is open')} on={me.showOnline} disabled={busy} onToggle={() => void act(() => setOnline(!me.showOnline))} />
      </HubSection>
      {by('blocked').length > 0 && (
        <HubSection title={t('Blocked')}>
          {by('blocked').map((f) => (
            <PersonRow key={f.handle} f={f}>
              <button type="button" className="chip" disabled={busy} onClick={() => void act(() => unblockFriend(f.handle))}>
                {t('Unblock')}
              </button>
            </PersonRow>
          ))}
        </HubSection>
      )}
    </>
  );
}

type Act = (fn: () => Promise<unknown>, done?: string) => Promise<boolean>;

/** Who someone is besides their name: their username if they have an account, else their friend code. */
const who = (f: { handle: string; username?: string | null }) => (f.username ? `@${f.username}` : handleText(f.handle));

function PersonRow({ f, children, onClick }: { f: { name: string; color: string; handle: string; username?: string | null; online?: boolean | null }; children?: ReactNode; onClick?: () => void }) {
  const inner = (
    <>
      <span className="friends-face-wrap">
        <Face name={f.name} color={f.color} />
        {f.online && <span className="online-dot" aria-hidden="true" />}
      </span>
      <span className="setting-text">
        <span className="setting-label">{f.name}</span>
        <span className="setting-hint">{f.online ? t('{who}, active now', { who: who(f) }) : who(f)}</span>
      </span>
    </>
  );
  return (
    <div className="setting-row hub-person">
      {onClick ? (
        <button type="button" className="hub-person-main" onClick={onClick}>
          {inner}
        </button>
      ) : (
        inner
      )}
      {children && <span className="hub-person-actions">{children}</span>}
    </div>
  );
}

/** For a guest, in the add-friend field's place: friends and stories need an account. */
function AccountNeeded() {
  return (
    <div className="hub-card">
      <p className="setting-hint">{t('Adding friends and posting stories needs an account. It’s free, and what this phone earned stays with you. Your crew on this phone works without one.')}</p>
      <BigButton variant="light" onClick={() => navigate(paths.settings, paths.hub('friends'))}>
        {t('Make an account')}
      </BigButton>
    </div>
  );
}

function AddFriend({ busy, onAdd }: { busy: boolean; onAdd: (typed: string) => Promise<boolean> }) {
  const [code, setCode] = useState('');
  const ok = addTarget(code) !== null;
  return (
    <form
      className="friends-add hub-add"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && ok) void onAdd(code.trim()).then((done) => done && setCode(''));
      }}
    >
      <input className="friends-input" value={code} onChange={(e) => setCode(e.target.value)} placeholder={t('Friend code or @username@input')} aria-label={t('Friend code or @username@input')} maxLength={21} type="search" autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" />
      <BigButton type="submit" disabled={busy || !ok}>
        {t('Add friend')}
      </BigButton>
    </form>
  );
}

/** Your friends, and (Premium) the leaderboard and head-to-head with each. */
function FriendList({ friends, busy, act }: { friends: Friend[]; busy: boolean; act: Act }) {
  const boards = useFeature('friends.boards');
  const [open, setOpen] = useState<Friend | null>(null);
  const [board, setBoard] = useState<BoardRow[] | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'remove' | 'block' | null>(null);

  useEffect(() => {
    if (!boards.unlocked) return;
    setBoardError(null);
    friendsBoard().then(setBoard, (e) => setBoardError(boardProblem(e)));
  }, [boards.unlocked, friends.length]);

  const mine = board?.find((r) => r.mine);
  const theirs = open && board?.find((r) => r.handle === open.handle);
  return (
    <>
      <HubSection title={t('Your friends')} note={friends.length ? undefined : t('No friends yet. Share your code, or add theirs.')}>
        {friends.map((f) => (
          <PersonRow
            key={f.handle}
            f={f}
            onClick={() => {
              setConfirm(null);
              setOpen(f);
            }}
          />
        ))}
      </HubSection>

      <HubSection title={t('Leaderboard')} note={boards.unlocked ? t('Games finished, you and the friends who share their stats. Nothing about drinking.') : undefined}>
        {!boards.unlocked ? (
          <HubRow icon="trophy" label={t('Friends’ leaderboard and head-to-head')} hint={t('Who played most, game by game')} locked onClick={boards.gate(() => undefined)} />
        ) : boardError ? (
          <p className="notice bad">{boardError}</p>
        ) : !board ? (
          <SkeletonList rows={3} />
        ) : (
          <Board rows={board} />
        )}
      </HubSection>

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ''} closeLabel={t('Done')}>
        {open && (
          <div className="hub-sheet">
            <p className="setting-hint">{open.online ? t('{who}, active now', { who: who(open) }) : who(open)}</p>
            <FriendStats key={open.handle} handle={open.handle} name={open.name} />
            {boards.unlocked && mine && (
              <>
                <h3 className="section-title">{t('Head-to-head')}</h3>
                {theirs ? <HeadToHead me={mine} them={theirs} /> : <p className="fine-print">{t('{name} doesn’t share their stats.', { name: open.name })}</p>}
              </>
            )}
            {!boards.unlocked && <HubRow icon="trophy" label={t('Head-to-head')} hint={t('Who played most, game by game')} locked onClick={boards.gate(() => undefined)} />}
            <div className="gn-actions">
              <button
                type="button"
                className="chip chip-remove"
                disabled={busy}
                onClick={() => (confirm === 'remove' ? void act(() => removeFriend(open.handle)).then((ok) => ok && setOpen(null)) : setConfirm('remove'))}
              >
                {confirm === 'remove' ? t('Tap again to remove') : t('Remove friend')}
              </button>
              <button
                type="button"
                className="chip chip-remove"
                disabled={busy}
                onClick={() => (confirm === 'block' ? void act(() => blockFriend(open.handle)).then((ok) => ok && setOpen(null)) : setConfirm('block'))}
              >
                {confirm === 'block' ? t('Tap again to block') : t('Block')}
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}

function Board({ rows }: { rows: BoardRow[] }) {
  const list = ranked(rows);
  return (
    <ol className="hub-board">
      {list.map((r, i) => (
        <li key={r.handle} className={r.mine ? 'mine' : undefined}>
          <span className="hub-rank">{i + 1}</span>
          <Face name={r.name} color={r.color} />
          <span className="gn-name">{r.mine ? t('You') : r.name}</span>
          <span className="profile-game-n">{t('{n} games', { n: r.total })}</span>
        </li>
      ))}
    </ol>
  );
}

function HeadToHead({ me, them }: { me: BoardRow; them: BoardRow }) {
  const games = headToHead(me.played, them.played).filter((x) => findGame(x.game));
  if (!games.length) return <p className="fine-print">{t('No games yet on either side.')}</p>;
  return (
    <table className="hub-h2h">
      <thead>
        <tr>
          <th scope="col">{t('Game')}</th>
          <th scope="col">{t('You')}</th>
          <th scope="col">{them.name}</th>
        </tr>
      </thead>
      <tbody>
        {games.map((x) => (
          <tr key={x.game}>
            <th scope="row">
              <span className="gn-glyph" aria-hidden="true">
                <GameGlyph game={findGame(x.game)!} />
              </span>
              {t(findGame(x.game)!.name)}
            </th>
            <td className={x.a > x.b ? 'lead' : undefined}>{x.a}</td>
            <td className={x.b > x.a ? 'lead' : undefined}>{x.b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Shared Groups (spec §7.3): free to make and join; their stats are Premium. */
function Groups({ groups, busy, act }: { groups: Group[]; busy: boolean; act: Act }) {
  const stats = useFeature('friends.boards');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [board, setBoard] = useState<BoardRow[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const open = groups.find((g) => g.id === openId) ?? null;

  const [boardError, setBoardError] = useState<string | null>(null);
  useEffect(() => {
    setBoard(null);
    setBoardError(null);
    if (!open || !stats.unlocked) return;
    // Another group opened before the answer came: it isn't that one's.
    let live = true;
    groupBoard(open.id).then((b) => live && setBoard(b), (e) => live && setBoardError(boardProblem(e)));
    return () => void (live = false);
  }, [openId, stats.unlocked]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <HubSection title={t('Groups')}>
      {groups.map((g) => (
        <HubRow
          key={g.id}
          icon="group"
          label={g.name}
          hint={t('{n} members', { n: g.members.length })}
          onClick={() => {
            setConfirm(false);
            setOpenId(g.id);
          }}
        />
      ))}
      <form
        className="setting-row hub-inline"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && name.trim()) void act(() => createGroup(name.trim()), t('Group made. Share its code to invite people.')).then((ok) => ok && setName(''));
        }}
      >
        <input className="friends-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder={t('New group’s name')} aria-label={t('New group’s name')} type="search" autoComplete="off" enterKeyHint="done" />
        <button type="submit" className="chip" disabled={busy || !name.trim()}>
          {t('Make')}
        </button>
      </form>
      <form
        className="setting-row hub-inline"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || code.replace(/\W/g, '').length < 6) return;
          void act(async () => {
            const r = await joinGroup(code);
            if (r !== 'joined') throw new Answer(r === 'full' ? t('That group is full (30 people).') : t('No group with that code.'));
          }, t('You’re in.')).then((ok) => ok && setCode(''));
        }}
      >
        <input className="friends-input" value={code} onChange={(e) => setCode(e.target.value)} maxLength={7} placeholder={t('Group code')} aria-label={t('Group code')} type="search" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" />
        <button type="submit" className="chip" disabled={busy || code.replace(/\W/g, '').length < 6}>
          {t('Join')}
        </button>
      </form>

      <Sheet open={!!open} onClose={() => setOpenId(null)} title={open?.name ?? ''} closeLabel={t('Done')}>
        {open && (
          <div className="hub-sheet">
            <div className="friends-code">
              <span className="setting-hint">{t('Group code')}</span>
              <strong>{open.code}</strong>
              <ShareChip label={t('Share the code')} text={t('Join my group “{name}” on prost {code}', { name: open.name, code: open.code })} />
            </div>
            <h3 className="section-title">{t('Members')}</h3>
            <ul className="friends-list">
              {open.members.map((m) => (
                <li key={m.handle}>
                  <Face name={m.name} color={m.color} />
                  <span className="friends-name">{m.name}</span>
                </li>
              ))}
            </ul>
            <h3 className="section-title">{t('Group stats')}</h3>
            {!stats.unlocked ? (
              <HubRow icon="trophy" label={t('Group stats')} hint={t('Who played most in the group, game by game')} locked onClick={stats.gate(() => undefined)} />
            ) : boardError ? (
              <p className="notice bad">{boardError}</p>
            ) : board ? (
              board.length ? <Board rows={board} /> : <p className="fine-print">{t('No stats shared in this group yet.')}</p>
            ) : (
              <SkeletonList rows={3} />
            )}
            <div className="gn-actions">
              <button type="button" className="chip chip-remove" disabled={busy} onClick={() => (confirm ? void act(() => (open.mine ? deleteGroup(open.id) : leaveGroup(open.id))).then((ok) => ok && setOpenId(null)) : setConfirm(true))}>
                {confirm ? t('Tap again') : open.mine ? t('Delete the group') : t('Leave the group')}
              </button>
              {open.mine && !confirm && (
                <button type="button" className="chip" disabled={busy} onClick={() => void act(() => leaveGroup(open.id)).then((ok) => ok && setOpenId(null))}>
                  {t('Leave the group')}
                </button>
              )}
            </div>
          </div>
        )}
      </Sheet>
    </HubSection>
  );
}

/** A friend's verified totals (free), when they share their stats. Game by game is the Premium head-to-head. */
function FriendStats({ handle, name }: { handle: string; name: string }) {
  const [stats, setStats] = useState<VerifiedStats | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    profileStats(handle).then(setStats, () => setFailed(true));
  }, [handle]);
  if (failed) return <p className="fine-print">{t('Their stats didn’t load. Try again in a moment.')}</p>;
  if (stats === undefined) return <SkeletonList rows={1} />;
  if (!stats) return <p className="fine-print">{t('{name} doesn’t share their stats.', { name })}</p>;
  return <VerifiedTiles stats={stats} />;
}
