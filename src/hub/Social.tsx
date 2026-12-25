import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Avatar from '../components/Avatar';
import BigButton from '../components/BigButton';
import Sheet from '../components/Sheet';
import { PlusIcon } from '../components/Icons';
import { Skeleton, SkeletonCard, SkeletonGroup, SkeletonList, SkeletonRow } from '../components/Skeleton';
import { GameGlyph } from '../home/AppIcon';
import { findGame } from '../games/registry';
import { t } from '../i18n';
import { useShareNote } from '../lib/share';
import { loadStats } from '../lib/stats';
import { captchaProblem } from '../components/CloudBits';
import { MakeAccount } from '../components/AccountSection';
import { CloudError, keptUser } from '../net/cloud';
import { refreshAccount, useAccount } from '../net/account';
import { useProfile } from '../net/profile';
import {
  addFriendTyped,
  addTarget,
  answerFriend,
  blockFriend,
  fetchFriends,
  friendsBoard,
  handleText,
  headToHead,
  joinedHandle,
  joinSocial,
  lastFriends,
  profileStats,
  publishStats,
  ranked,
  removeFriend,
  setOnline,
  setShowStats,
  unblockFriend,
  type BoardRow,
  type Friend,
  type SocialMe,
  type VerifiedStats,
} from '../net/social';
import { inviteMessage } from '../screens/Settings';
import { VerifiedTiles } from './VerifiedStats';
import { useFeature } from '../premium/catalog';
import { HubRow, HubSection, Switch } from './HubPage';

/** An answer to show as it is (a wrong code): the action didn't happen. */
class Answer extends Error {}

/** What went wrong, in words. */
const problem = (e: unknown) =>
  e instanceof Answer
    ? e.message
    : e instanceof CloudError && e.kind === 'offline'
    ? t('You’re offline. Friends need a connection; playing doesn’t.')
    : e instanceof CloudError && e.kind === 'account'
    ? t('Friends need an account. Make one in Settings, it’s free.')
    : e instanceof CloudError && e.kind === 'too-big'
      ? t('That’s the limit for now. Try again tomorrow, or remove some first.')
      : (captchaProblem(e) ?? t('That didn’t work. Try again in a moment.'));

/** Sends your friend code on, with the link to prost; where it lands on the clipboard instead, the chip says so for a moment. */
function ShareCode({ code }: { code: string }) {
  const [note, share] = useShareNote();
  return (
    <button type="button" className="chip" onClick={() => void share({ text: t('Add me on prost {code}', { code }), url: inviteMessage().url, copy: code })}>
      <span key={note ?? 'share'} className="swap-in" aria-live="polite">
        {note === 'copied' ? t('Copied') : note === 'failed' ? t('Couldn’t copy') : t('Share')}
      </span>
    </button>
  );
}

/** A leaderboard that didn't load: the server's own Premium check says no, or the usual. */
const boardProblem = (e: unknown) => (e instanceof CloudError && e.kind === 'premium' ? t('Your Premium isn’t confirmed by the server yet. Try Restore purchases.') : problem(e));

function Face({ name, color }: { name: string; color: string }) {
  return (
    <span className="friends-face">
      <Avatar name={name} color={color} />
    </span>
  );
}

/**
 * Friends on the server (spec §8): your friend code, adding by theirs, requests and the list; the
 * leaderboard (Premium) and privacy behind a row each. For accounts, free but the leaderboard.
 */
export default function Social() {
  const { profile } = useProfile();
  // Friends are for accounts; a guest keeps the crew on this phone. Known before the server is asked, and
  // left alone while the guest makes an account below (MakeAccount says when that is done).
  const [guest, setGuest] = useState(() => keptUser()?.is_anonymous !== false);
  const [me, setMe] = useState<SocialMe | null | undefined>(() => lastFriends.get()?.me ?? (guest && !joinedHandle() ? null : undefined));
  const [friends, setFriends] = useState<Friend[]>(() => lastFriends.get()?.friends ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [privacy, setPrivacy] = useState(false);
  const published = useRef(false);
  // Someone who just made an account may have no name in My Profile yet.
  const { username } = useAccount();
  const name = profile.name.trim() || username || '';

  const refresh = useCallback(async () => {
    setError(null);
    try {
      // Who this phone is (it never makes a user).
      const asked = refreshAccount().then(
        (who) => (setGuest(!who.permanent), who.permanent),
        () => undefined,
      );
      // A guest who never had a code has nothing there to ask for (asking would make a user).
      if (keptUser()?.is_anonymous !== false && !joinedHandle() && !(await asked)) return setMe(null);
      let { me: mine, friends: list } = await fetchFriends();
      // The profile's name or colour changed on this phone since: the friends see the new one.
      if (mine && (mine.name !== profile.name.trim() || mine.color !== profile.color.toLowerCase()) && profile.name.trim()) {
        await joinSocial(profile.name, profile.color);
        mine = { ...mine, name: profile.name.trim(), color: profile.color.toLowerCase() };
        lastFriends.set({ me: mine, friends: list });
      }
      setMe(mine);
      setFriends(list);
      if (!mine) return;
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
  const act: Act = async (fn) => {
    if (busy) return false;
    setBusy(true);
    setNote(null);
    try {
      await fn();
      await refresh();
      return true;
    } catch (e) {
      setNote(problem(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const needsAccount = (
    <MakeAccount
      why={t('Friends need an account. It’s free, and what this phone earned stays with you.')}
      onDone={() => {
        setGuest(false);
        void refresh();
      }}
    />
  );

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
    if (guest) return needsAccount;
    return (
      <div className="hub-card">
        <p className="setting-hint">{t('Friends see your name and colour, when you’re active and how often you played each game. You can turn the last two off.')}</p>
        {error && <p className="notice bad">{error}</p>}
        <BigButton busy={busy} disabled={!name} onClick={() => void act(() => joinSocial(name, profile.color))}>
          {t('Get my friend code')}
        </BigButton>
        {!name && <p className="fine-print">{t('Put your name in My Profile first.')}</p>}
      </div>
    );
  }

  const by = (s: Friend['state']) => friends.filter((f) => f.state === s);
  // Also inside the open window: on the page alone it would stand behind it.
  const notice = note && (
    <p className="notice" role="status">
      {note}
    </p>
  );
  return (
    <>
      {error && <p className="notice bad">{error}</p>}
      {guest ? (
        needsAccount
      ) : (
        <>
          <div className="friends-code">
            <span className="setting-hint">{t('Your friend code')}</span>
            <strong>{handleText(me.handle)}</strong>
            {me.username && <span className="setting-hint">@{me.username}</span>}
            <ShareCode code={handleText(me.handle)} />
          </div>
          <AddFriend
            busy={busy}
            onAdd={(typed) =>
              act(async () => {
                const r = await addFriendTyped(typed);
                if (r === 'not-found') throw new Answer(t('No one with that code or username.'));
                setNote(r === 'friends' ? t('You’re friends now.') : t('Asked. You’re friends once they say yes.'));
              })
            }
          />
        </>
      )}
      {notice}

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

      <FriendList friends={by('friend')} asked={by('outgoing')} busy={busy} act={act} notice={notice} onOpen={() => setNote(null)}>
        <HubRow
          icon="shield"
          label={t('Privacy')}
          onClick={() => {
            setNote(null);
            setPrivacy(true);
          }}
        />
      </FriendList>

      <Sheet open={privacy} onClose={() => setPrivacy(false)} title={t('Privacy')} closeLabel={t('Done')}>
        <div className="hub-sheet">
          {notice}
          <div className="settings-list">
            <Switch label={t('Share my stats')} hint={t('Friends see how often you played each game')} on={me.showStats} disabled={busy} onToggle={() => void act(() => setShowStats(!me.showStats))} />
            <Switch label={t('Show when I’m active')} hint={t('Friends see “Active now” while the app is open')} on={me.showOnline} disabled={busy} onToggle={() => void act(() => setOnline(!me.showOnline))} />
          </div>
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
        </div>
      </Sheet>
    </>
  );
}

type Act = (fn: () => Promise<unknown>) => Promise<boolean>;

/** Who someone is besides their name: their username if they have an account, else their friend code. */
const who = (f: { handle: string; username?: string | null }) => (f.username ? `@${f.username}` : handleText(f.handle));

function PersonRow({ f, hint, children, onClick }: { f: Friend; hint?: string; children?: ReactNode; onClick?: () => void }) {
  const inner = (
    <>
      <span className="friends-face-wrap">
        <Face name={f.name} color={f.color} />
        {f.online && <span className="online-dot" aria-hidden="true" />}
      </span>
      <span className="setting-text">
        <span className="setting-label">{f.name}</span>
        <span className="setting-hint">{hint ?? (f.online ? t('{who}, active now', { who: who(f) }) : who(f))}</span>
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

function AddFriend({ busy, onAdd }: { busy: boolean; onAdd: (typed: string) => Promise<boolean> }) {
  const [code, setCode] = useState('');
  const ok = addTarget(code) !== null;
  return (
    <form
      className="add-player"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && ok) void onAdd(code.trim()).then((done) => done && setCode(''));
      }}
    >
      <input className="add-player-input" value={code} onChange={(e) => setCode(e.target.value)} placeholder={t('Friend code or @username@input')} aria-label={t('Friend code or @username@input')} maxLength={21} type="search" autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" />
      <button type="submit" className="add-player-btn" aria-label={t('Add friend')} disabled={busy || !ok}>
        <PlusIcon />
      </button>
    </form>
  );
}

/** Your friends and the ones who haven't answered yet, and (Premium) the leaderboard and head-to-head with each. */
function FriendList({ friends, asked, busy, act, notice, onOpen, children }: { friends: Friend[]; asked: Friend[]; busy: boolean; act: Act; notice: ReactNode; onOpen: () => void; children: ReactNode }) {
  const boards = useFeature('friends.boards');
  const [open, setOpen] = useState<Friend | null>(null);
  const [ranking, setRanking] = useState(false);
  const [board, setBoard] = useState<BoardRow[] | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'remove' | 'block' | null>(null);

  useEffect(() => {
    if (!boards.unlocked || !friends.length) return;
    setBoardError(null);
    friendsBoard().then(setBoard, (e) => setBoardError(boardProblem(e)));
  }, [boards.unlocked, friends.length]);

  const mine = board?.find((r) => r.mine);
  const theirs = open && board?.find((r) => r.handle === open.handle);
  return (
    <>
      <HubSection title={t('Your friends')} note={friends.length + asked.length ? undefined : t('No friends yet. Share your code, or add theirs.')}>
        {friends.map((f) => (
          <PersonRow
            key={f.handle}
            f={f}
            onClick={() => {
              setConfirm(null);
              onOpen();
              setOpen(f);
            }}
          />
        ))}
        {asked.map((f) => (
          <PersonRow key={f.handle} f={f} hint={t('Asked')}>
            <button type="button" className="chip" disabled={busy} onClick={() => void act(() => removeFriend(f.handle))}>
              {t('Cancel')}
            </button>
          </PersonRow>
        ))}
      </HubSection>

      <HubSection>
        {friends.length > 0 && <HubRow icon="trophy" label={t('Leaderboard')} locked={!boards.unlocked} onClick={boards.gate(() => setRanking(true))} />}
        {children}
      </HubSection>

      <Sheet open={ranking && boards.unlocked} onClose={() => setRanking(false)} title={t('Leaderboard')} closeLabel={t('Done')}>
        <div className="hub-sheet">
          {boardError ? <p className="notice bad">{boardError}</p> : !board ? <SkeletonList rows={3} /> : <Board rows={board} />}
          <p className="fine-print">{t('Games finished, you and the friends who share their stats. Nothing about drinking.')}</p>
        </div>
      </Sheet>

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ''} closeLabel={t('Done')}>
        {open && (
          <div className="hub-sheet">
            {notice}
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
