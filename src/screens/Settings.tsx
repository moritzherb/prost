import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import Alert from '../components/Alert';
import AccountSection, { AccountBox } from '../components/AccountSection';
import Avatar from '../components/Avatar';
import CloudBackup from '../components/CloudBackup';
import BigButton from '../components/BigButton';
import Sheet from '../components/Sheet';
import Glyph from '../components/Glyph';
import Collection from '../premium/Collection';
import { openPaywall } from '../premium/paywallStore';
import { useEntitlements } from '../premium/store';
import { setTesterPremium, testerAvailable } from '../premium/tester';
import { BackIcon, ChevronIcon, PeopleIcon, PersonIcon, PlusIcon, RowIcon } from '../components/Icons';
import SearchPill from '../components/SearchPill';
import SettingRow, { type Tone } from '../components/SettingRow';
import TopBar, { RoundButton } from '../components/TopBar';
import { getLang, LANGS, t, tx } from '../i18n';
import { buzz, fxSettings, sfx } from '../lib/fx';
import { useLayer } from '../lib/layers';
import { openLegal } from '../lib/legal';
import { sharp } from '../lib/photo';
import { useShareNote } from '../lib/share';
import { appIcon, isNative, onNative, privacyOptions, toNative } from '../lib/native';
import { type PhoneSetting } from '../lib/platform';
import { backTo, navigate, paths } from '../lib/router';
import { GROUND, setThemeColor } from '../lib/themeColor';
import { loadPhoto, openPhoto, photoFrom, savePhoto, WALLPAPERS } from '../lib/wallpaper';
import PhotoCrop from '../components/PhotoCrop';
import { useAccount } from '../net/account';
import { cloudOn } from '../net/cloud';
import { useProfile } from '../net/profile';
import { useAchievements } from '../hub/Achievements';
import type { AchievementId } from '../progress/achievements';
import { resetHome } from '../home/order';
import { searchGames } from '../home/search-logic';
import { usePlatform } from '../home/usePlatform';
import Stepper from '../components/Stepper';
import { saveConfig, useShotConfig } from '../shot/config';
import { MAX_MINUTES, MIN_MINUTES } from '../shot/logic';
import { useRoom } from '../net/RoomProvider';
import { useApp } from '../state/AppState';
import './Settings.css';

/** In the new look: whose home screen. */
const PHONES: { id: PhoneSetting; label: string }[] = [
  { id: 'auto', label: tx('Auto') },
  { id: 'ios', label: tx('iPhone') },
  { id: 'android', label: tx('Android') },
];

/** A row of two or three choices, one picked. */
function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: { id: T; label: string }[]; onPick: (id: T) => void }) {
  return (
    <span className="look-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          className={value === o.id ? 'active' : ''}
          onClick={() => {
            sfx.pop();
            buzz();
            onPick(o.id);
          }}
        >
          {t(o.label)}
        </button>
      ))}
    </span>
  );
}

/** The home screen's wallpaper (new look): the ground, a made one, or a photo from the phone. */
function WallpaperRow() {
  const { settings, updateSettings } = useApp();
  const [photo, setPhoto] = useState(loadPhoto);
  const [busy, setBusy] = useState(false);
  // A photo picked from the phone, before it's set: its part is chosen first (or another photo).
  const [cropping, setCropping] = useState<{ img: HTMLImageElement; done: () => void } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const current = settings.wallpaper ?? 'ground';
  const stopCropping = () => {
    cropping?.done();
    setCropping(null);
  };
  const pick = (wallpaper: string) => {
    sfx.pop();
    buzz();
    updateSettings({ wallpaper });
  };
  return (
    <div className="setting-row wall-row">
      <span className="setting-emoji" aria-hidden="true"><RowIcon name="wallpaper" /></span>
      <span className="setting-text">
        <span className="setting-label">{t('Wallpaper')}</span>
      </span>
      <span className="wall-options" role="radiogroup" aria-label={t('Wallpaper')}>
        {WALLPAPERS.map((w) => (
          <button
            key={w.id}
            type="button"
            role="radio"
            aria-checked={current === w.id}
            aria-label={t(w.label)}
            className={`wall-swatch${current === w.id ? ' active' : ''}`}
            style={w.background ? { background: w.background } : undefined}
            onClick={() => pick(w.id)}
          />
        ))}
        {photo && (
          <button
            type="button"
            role="radio"
            aria-checked={current === 'photo'}
            aria-label={t('Your photo')}
            className={`wall-swatch${current === 'photo' ? ' active' : ''}`}
            style={{ background: `url("${photo.data}") center / cover` }}
            onClick={() => pick('photo')}
          />
        )}
        <button type="button" className="wall-swatch add" aria-label={t('Choose a photo')} disabled={busy} onClick={() => input.current?.click()}>
          <PlusIcon />
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setBusy(true);
            try {
              setCropping(await openPhoto(file));
            } catch {
              // Not an image the phone can read: nothing changes.
            } finally {
              setBusy(false);
            }
          }}
        />
      </span>
      {cropping && (
        <PhotoCrop
          img={cropping.img}
          onCancel={stopCropping}
          wallpaper={{
            aspect: window.innerWidth / Math.max(1, window.innerHeight),
            onArea: (area) => {
              try {
                const p = photoFrom(cropping.img, area);
                savePhoto(p);
                setPhoto(p);
                pick('photo');
              } catch {
                // The phone couldn't draw it: nothing changes.
              }
              stopCropping();
            },
            // Back to the phone's photos, to pick another one (this tap opens them).
            onBack: () => {
              stopCropping();
              input.current?.click();
            },
          }}
        />
      )}
    </div>
  );
}

/**
 * Shot-o-Clock on this phone: on or off, and how many minutes between one and the next (a random
 * moment in between). In a room the host's counts for everyone (src/shot).
 */
function ShotSettings() {
  const config = useShotConfig();
  const room = useRoom();
  const guest = room.role === 'guest' && !!room.code;
  const minutes = (n: number) => t('{n} min', { n });
  return (
    <section className="section">
      <div className="settings-list">
        <SettingRow
          icon={<RowIcon name="alarm" />}
          tone="orange"
          label={t('Shot-o-Clock')}
          hint={t('Every few minutes the screen turns a colour: everyone touches something that colour')}
          on={config.on}
          onClick={() => {
            saveConfig({ ...config, on: !config.on });
            sfx.pop();
            buzz();
          }}
        />
        {config.on && (
          <div className="setting-row shot-range">
            <Stepper label={t('At the earliest')} value={config.min} min={MIN_MINUTES} max={MAX_MINUTES - 1} name={minutes} onChange={(min) => saveConfig({ ...config, min, max: Math.max(config.max, min + 1) })} />
            <Stepper label={t('At the latest')} value={config.max} min={MIN_MINUTES + 1} max={MAX_MINUTES} name={minutes} onChange={(max) => saveConfig({ ...config, max, min: Math.min(config.min, max - 1) })} />
          </div>
        )}
      </div>
      <p className="fine-print">
        {guest
          ? t('You’re in a room: the host’s Shot-o-Clock counts for everyone there.')
          : t('Works while the app is open. A phone that was locked shows it as soon as it’s back. In a room the host’s counts for everyone.')}
      </p>
    </section>
  );
}

/** The home screens as they first were: the games taken off it back, the first order. */
function ResetHomeRow() {
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <>
      <SettingRow icon={<RowIcon name="reset" />} label={t('Reset home screen')} value={done ? '✓' : undefined} disabled={done} onClick={() => setAsking(true)} />
      {/* It can't be undone (your own order and the games you took off go), so it asks first. */}
      {asking && (
        <Alert
          title={t('Reset home screen?')}
          text={t('Every game comes back, in the first order. Your own order is gone.')}
          action={t('Reset')}
          onConfirm={() => {
            resetHome();
            setDone(true);
            setAsking(false);
            sfx.pop();
            buzz();
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
}

/**
 * The privacy policy, on the website (in the store app: in the phone's browser). On the home-screen
 * app there's no browser bar to come back with, so it opens in place and its own back button returns.
 */
const openPrivacy = () => openLegal();

/** Whether the store app offers the ad privacy choices (the law asks for them in some places, e.g. the EU). */
function useAdChoices() {
  const [shown, setShown] = useState(privacyOptions);
  useEffect(() => onNative((msg) => msg.type === 'ads' && setShown(msg.privacyOptions)), []);
  return isNative && shown;
}

/** The app icons (mobile/assets/icons, the same die in other colours): `name` as the store app knows it. */
const APP_ICONS: { name: string | null; label: string; face: string; pip: string; bg: string; need?: AchievementId; needLabel?: string }[] = [
  { name: null, label: tx('Lime'), face: '#c6f03c', pip: '#14150f', bg: '#24251f' },
  { name: 'Pink', label: tx('Pink'), face: '#ff74b5', pip: '#14150f', bg: '#24251f' },
  { name: 'Ocean', label: tx('Ocean'), face: '#5cbcfa', pip: '#14150f', bg: '#24251f' },
  { name: 'Gold', label: tx('Gold'), face: '#fbd25a', pip: '#14150f', bg: '#24251f' },
  { name: 'Night', label: tx('Night'), face: '#ececE6', pip: '#14150f', bg: '#121310' },
  { name: 'Lime', label: tx('Lime on dark'), face: '#1c1d18', pip: '#c6f03c', bg: '#bfe835' },
  // Earned (owner decision): each with its game-count achievement.
  { name: 'Bronze', label: tx('Bronze'), face: '#e09a5c', pip: '#14150f', bg: '#24251f', need: 'games-100', needLabel: tx('Finish 100 games.') },
  { name: 'Silver', label: tx('Silver'), face: '#d5dae0', pip: '#14150f', bg: '#24251f', need: 'games-500', needLabel: tx('Finish 500 games.') },
  { name: 'GoldMedal', label: tx('Gold Medal'), face: '#f2b81c', pip: '#14150f', bg: '#24251f', need: 'games-1000', needLabel: tx('Finish 1,000 games.') },
  { name: 'Diamond', label: tx('Diamond'), face: '#a9ecff', pip: '#14150f', bg: '#24251f', need: 'games-10000', needLabel: tx('Finish 10,000 games.') },
];

/** The app icons to pick; the earned ones locked until their achievement is done. */
function IconPicks({ current }: { current: string | null }) {
  const list = useAchievements();
  const earned = new Set(list.filter((a) => a.done).map((a) => a.id));
  const [iconHint, setIconHint] = useState<string | null>(null);
  return (
    <>
      <div className="icon-picks" role="radiogroup" aria-label={t('App icon')}>
        {APP_ICONS.map((i) => {
          const locked = !!i.need && !earned.has(i.need);
          return (
            <button
              key={i.label}
              type="button"
              role="radio"
              aria-checked={current === i.name}
              aria-disabled={locked || undefined}
              className={`icon-pick${current === i.name ? ' on' : ''}${locked ? ' locked' : ''}`}
              onClick={() => {
                if (locked) return void setIconHint(i.needLabel ?? null);
                sfx.pop();
                buzz();
                toNative({ type: 'icon', name: i.name });
              }}
            >
              <span className="icon-pick-wrap">
                <DieIcon {...i} />
                {locked && (
                  <span className="icon-pick-lock" aria-hidden="true">
                    <Glyph name="lock" />
                  </span>
                )}
              </span>
              <span>{t(i.label)}</span>
              {locked && <span className="sr-only">{t(i.needLabel ?? '')}</span>}
            </button>
          );
        })}
      </div>
      <p className="fine-print" aria-live="polite">{iconHint ? t('Unlocks with an achievement: {what}', { what: t(iconHint) }) : t('Bronze, Silver, Gold Medal and Diamond unlock with the achievements for 100, 500, 1,000 and 10,000 finished games.')}</p>
    </>
  );
}

/** A small picture of an app icon: the die showing five on its ground. */
function DieIcon({ face, pip, bg }: { face: string; pip: string; bg: string }) {
  return (
    <svg className="icon-pick-art" viewBox="0 0 60 60" aria-hidden="true">
      <rect width="60" height="60" rx="14" fill={bg} />
      <g transform="rotate(-12 30 30)">
        <rect x="14" y="14" width="32" height="32" rx="8" fill={face} />
        {[
          [21.5, 21.5],
          [38.5, 21.5],
          [30, 30],
          [21.5, 38.5],
          [38.5, 38.5],
        ].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="3.2" fill={pip} />
        ))}
      </g>
    </svg>
  );
}

/** The store app's icon state (it tells the page when the page starts and after each change). */
function useAppIcon() {
  const [state, setState] = useState(appIcon);
  useEffect(() => onNative((msg) => msg.type === 'icon' && setState({ supported: msg.supported, current: msg.current })), []);
  return state;
}

/** What friends get to find prost: a line and the link (the share sheet, or the link copied where there's none). */
export const inviteMessage = () => ({ text: t('Let’s play prost together:'), url: `${window.location.origin}${window.location.pathname}` });

/** The pages inside the settings. */
type Page = 'account';
const PAGES: Record<Page, string> = { account: tx('Account & backup') };
const isPage = (page: string | undefined): page is Page => !!page && page in PAGES && (page !== 'account' || cloudOn);

interface Item {
  label: string;
  icon: ReactNode;
  tone?: Tone;
  /** What it does. An iPhone's list has no room for it: there only a switch says it. */
  hint?: string;
  /** What is set. */
  value?: string;
  on?: boolean;
  /** The page it is on, where a search found it. */
  inside?: string;
  act: () => void;
}

/** One of the page's rows in the way of the phone it runs on: what is set at the right with an arrow (iPhone), or in the line under the name (Android). */
function ItemRow({ item: { inside, value, hint, act, ...row } }: { item: Item }) {
  const ios = usePlatform() === 'ios';
  if (!ios) return <SettingRow {...row} hint={inside ?? value ?? hint} onClick={act} />;
  const flips = row.on !== undefined;
  return <SettingRow {...row} hint={inside ?? (flips ? hint : undefined)} value={value} leads={!flips} onClick={act} />;
}

/** Searching the settings: on an iPhone the bar floats at the bottom and rides on the keyboard, on Android it is the bar on top. */
function SearchBar({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const ios = usePlatform() === 'ios';
  const input = useRef<HTMLInputElement>(null);
  const end = () => {
    onQuery('');
    input.current?.blur();
  };
  // The phone's back button ends the search first.
  useLayer(!!query, end);
  return (
    <div className="set-search" data-lift>
      <SearchPill
        ref={input}
        value={query}
        placeholder={ios ? t('Search') : t('Search settings')}
        aria-label={t('Search settings')}
        onClear={end}
        onChange={(e) => {
          onQuery(e.target.value);
          // What it finds begins at the top (the page scrolls in itself while someone writes: lib/keyboard.ts).
          document.getElementById('root')?.scrollTo(0, 0);
        }}
      />
    </div>
  );
}

/** Who plays on this phone, first of all; under it the account. `onCreate`: without an account that comes first, and the profile under it. */
function MeCard({ account, me, onCreate }: { account: Item; me: Item; onCreate?: () => void }) {
  const ios = usePlatform() === 'ios';
  const { profile } = useProfile();
  return (
    <div className="settings-list set-me">
      <button type="button" className="setting-row set-profile" onClick={onCreate ?? me.act}>
        <span className="set-avatar" aria-hidden="true">
          <Avatar name={profile.name} color={profile.color} photo={sharp(profile.photo)} />
        </span>
        <span className="setting-text">
          <span className="setting-label">{onCreate ? t('Create account') : profile.name.trim() || me.label}</span>
          <span className="setting-hint">{onCreate ? t('Your stats, friends and purchases on every phone') : me.hint}</span>
        </span>
        {ios && (
          <span className="look-chevron" aria-hidden="true">
            <ChevronIcon />
          </span>
        )}
      </button>
      {onCreate && <ItemRow item={me} />}
      {cloudOn && <ItemRow item={account} />}
    </div>
  );
}

const openProfile = () => navigate(paths.profile, paths.settings);
const openPage = (page: Page) => navigate(`${paths.settings}/${page}`, paths.settings);

/**
 * The settings, laid out like the phone's own: an iPhone's (the profile first, coloured icons, what is
 * set at the right, the search at the bottom) or an Android phone's (the search on top, round icons, a
 * line under each name). `page`: one of the pages inside.
 */
export default function Settings({ page }: { page?: string }) {
  const ios = usePlatform() === 'ios';
  const { settings, updateSettings } = useApp();
  const adChoices = useAdChoices();
  const [backsOpen, setBacksOpen] = useState(false);
  const [diceOpen, setDiceOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [iconsOpen, setIconsOpen] = useState(false);
  const [homeOpen, setHomeOpen] = useState(false);
  const [shotOpen, setShotOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [inviteNote, invite] = useShareNote();
  const [query, setQuery] = useState('');
  const icons = useAppIcon();
  const shot = useShotConfig();
  const { permanent, username } = useAccount();
  const premium = useEntitlements().has('premium');
  const inside = isPage(page) ? page : null;
  const language = LANGS.find((l) => l.id === getLang())?.label ?? '';

  // An iPhone's settings are black in the dark (Settings.css), the strip and the bars round the page too.
  useLayoutEffect(() => {
    document.documentElement.dataset.page = 'settings';
    return () => void delete document.documentElement.dataset.page;
  }, []);
  // (After the app's own colour: state/AppState.tsx sets that later than a layout effect in here.)
  useEffect(() => {
    if (!ios) return;
    setThemeColor(GROUND[0], '#000000');
    return () => setThemeColor(GROUND[0], GROUND[1]);
  }, [ios]);

  // iPhone: the large title scrolled away under the bar, its small one shows there.
  const head = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLParagraphElement>(null);
  const [under, setUnder] = useState(false);
  useEffect(() => {
    setUnder(false);
    if (!title.current) return;
    const watch = new IntersectionObserver(([e]) => setUnder(!e.isIntersecting), { rootMargin: `-${head.current?.offsetHeight ?? 0}px 0px 0px` });
    watch.observe(title.current);
    return () => watch.disconnect();
  }, [ios, inside]);

  const flip = (key: 'sound' | 'haptics' | 'clean' | 'knowAll') => {
    const on = !settings[key];
    // Switching it off brings every game's explanations back (also older marks, game by game).
    updateSettings(key === 'knowAll' ? { knowAll: on, known: [] } : { [key]: on });
    // Apply immediately so the feedback reflects the new state (sound ON = you hear it).
    if (key === 'sound' || key === 'haptics') fxSettings[key] = on;
    sfx.pop();
    buzz();
  };

  const account: Item = { label: t('Account & backup'), icon: <PersonIcon />, tone: 'blue', value: permanent ? (username ? `@${username}` : t('Signed in')) : undefined, act: () => openPage('account') };
  const me: Item = { label: t('Your profile'), icon: <PersonIcon />, hint: t('Name, photo and stats'), act: openProfile };
  const home: Item = { label: t('Home screen'), icon: <RowIcon name="phone" />, tone: 'indigo', hint: t('Phone, Wallpaper, Order'), act: () => setHomeOpen(true) };
  const groups: (Item | false)[][] = [
    [
      { label: t('Sounds'), icon: <RowIcon name="sound" />, tone: 'pink', on: settings.sound, act: () => flip('sound') },
      { label: t('Vibration'), icon: <RowIcon name="vibrate" />, tone: 'red', on: settings.haptics, act: () => flip('haptics') },
      { label: t('Shot-o-Clock'), icon: <RowIcon name="alarm" />, tone: 'orange', value: shot.on ? t('On') : t('Off'), act: () => setShotOpen(true) },
      // The app speaks the phone's language; it's changed in the phone's settings.
      { label: t('Language'), icon: <RowIcon name="lang" />, tone: 'blue', value: language, act: () => setLangOpen(true) },
    ],
    [
      home,
      { label: t('Cards'), icon: <Glyph name="cards" />, tone: 'red', hint: t('How the backs of the cards look, and how a drawn card shows itself'), act: () => setBacksOpen(true) },
      { label: t('Dice, tables & worlds'), icon: <Glyph name="dice" />, tone: 'green', hint: t('How the dice, the tables, the Number Flip box and the Party worlds look'), act: () => setDiceOpen(true) },
      icons.supported && { label: t('App icon'), icon: <RowIcon name="appicon" />, value: t(APP_ICONS.find((i) => i.name === icons.current)?.label ?? 'Lime'), act: () => setIconsOpen(true) },
    ],
    [
      { label: t('Clean table'), icon: <RowIcon name="clean" />, tone: 'teal', hint: t('Just the cards and buttons you need'), on: !!settings.clean, act: () => flip('clean') },
      { label: t('We know the games'), icon: <RowIcon name="know" />, tone: 'purple', hint: t('Explanations stay behind the ? button'), on: !!settings.knowAll, act: () => flip('knowAll') },
    ],
    [
      { label: t('prost Premium'), icon: <Glyph name="crown" />, tone: 'orange', hint: t('No ads, Premium modes, restore purchases'), act: () => openPaywall() },
      // TEMPORARY (premium/tester.ts): Premium without buying it, in the website and in the staging app.
      testerAvailable && { label: t('Test: Premium for me'), icon: <Glyph name="crown" />, hint: t('All of Premium, for testing'), on: premium, act: () => setTesterPremium(!premium) },
      { label: t('Friends'), icon: <PeopleIcon />, tone: 'blue', hint: t('Your code, and the friends you’ve added'), act: () => navigate(paths.hub('friends'), paths.settings) },
      { label: t('Invite friends'), icon: <RowIcon name="invite" />, tone: 'green', hint: t('Send them prost'), value: inviteNote === 'copied' ? t('Link copied ✓') : inviteNote === 'failed' ? t('Couldn’t copy') : undefined, act: () => void invite(inviteMessage()) },
      isNative && { label: t('Rate prost'), icon: <RowIcon name="star" />, tone: 'purple', hint: t('A few stars help a lot'), act: () => toNative({ type: 'review' }) },
    ],
    [
      { label: t('Privacy policy'), icon: <RowIcon name="lock" />, tone: 'blue', hint: t('Privacy, Terms of use, Imprint'), act: openPrivacy },
      adChoices && { label: t('Ad choices'), icon: <RowIcon name="ads" />, hint: t('Change what the ads may use'), act: () => toNative({ type: 'privacy' }) },
    ],
  ];

  const found = () => {
    const on = (item: Item, labels: string[]) => labels.map((label): Item => ({ ...item, label, value: undefined, hint: undefined, inside: item.label }));
    const all: Item[] = [
      me,
      ...(cloudOn ? [account] : []),
      ...groups.flat().filter((i) => !!i),
      ...on(home, [t('Wallpaper'), t('Reset home screen')]),
      ...(cloudOn
        ? on(account, [
            ...(permanent ? [t('Password'), t('Sign out'), t('Delete account'), t('Sync with my account')] : [t('Create an account or sign in'), t('Keep my backup up to date')]),
            t('Make a backup code'),
            t('Bring in a backup'),
            t('Delete my data on the server'),
          ])
        : []),
    ];
    return searchGames(query, all, (i) => [i.label, i.value ?? '', i.hint ?? '']);
  };

  const searching = !inside && !!query.trim();
  const results = searching ? found() : [];
  const back = () => navigate(inside ? paths.settings : backTo(paths.home));
  const name = t(inside ? PAGES[inside] : 'Settings');

  return (
    <main className="screen settings-page">
      <div ref={head} className={`screen-head${under ? ' under' : ''}${inside ? ' inside' : ''}`}>
        {ios ? (
          <TopBar title={name} onBack={back} />
        ) : inside ? (
          <>
            <TopBar onBack={back} />
            <h1 className="large-title">{name}</h1>
          </>
        ) : (
          <header className="top-bar set-bar">
            <h1 className="sr-only">{name}</h1>
            <div className="top-bar-side">
              <RoundButton onClick={back} label={t('Back')}>
                <BackIcon />
              </RoundButton>
            </div>
            <SearchBar query={query} onQuery={setQuery} />
          </header>
        )}
      </div>
      {ios && !inside && (
        <p ref={title} className="large-title" aria-hidden="true">
          {name}
        </p>
      )}

      {inside === 'account' && (
        <>
          <AccountSection />
          <CloudBackup />
        </>
      )}

      {searching && results.length > 0 && (
        <div className="settings-list">
          {results.map((item) => (
            <ItemRow key={`${item.inside}/${item.label}`} item={item} />
          ))}
        </div>
      )}
      {searching && !results.length && (
        <p className="set-none" role="status">
          {t('No results for “{q}”', { q: query.trim() })}
        </p>
      )}

      {!inside && !searching && (
        <>
          <MeCard account={account} me={me} onCreate={cloudOn && !permanent ? () => setAccountOpen(true) : undefined} />
          {groups.map((group, i) => (
            <div key={i} className="settings-list">
              {group.map((item) => item && <ItemRow key={item.label} item={item} />)}
            </div>
          ))}
          <section className="panel">
            <h2 className="section-title">{t('Play nice')}</h2>
            <ul className="plain-list">
              <li>{t('Every sip can be water or an alcohol-free drink. No pressure, ever.')}</li>
              <li>{t('Eat something before you start.')}</li>
              <li>{t('Never drink and drive. Plan your ride home.')}</li>
              <li>{t('Look out for your mates.')}</li>
            </ul>
          </section>
        </>
      )}
      {ios && !inside && <SearchBar query={query} onQuery={setQuery} />}

      <Collection open={backsOpen} onClose={() => setBacksOpen(false)} categories={['card-back', 'reveal']} title={t('Cards')} />
      <Collection open={diceOpen} onClose={() => setDiceOpen(false)} categories={['dice', 'table', 'box', 'party-world']} title={t('Dice, tables & worlds')} />
      <Sheet open={homeOpen} onClose={() => setHomeOpen(false)} title={t('Home screen')} closeLabel={t('Done')}>
        <div className="set-box"><HomeSettings /></div>
      </Sheet>
      <Sheet open={shotOpen} onClose={() => setShotOpen(false)} title={t('Shot-o-Clock')} closeLabel={t('Done')}>
        <div className="set-box"><ShotSettings /></div>
      </Sheet>
      <AccountBox open={accountOpen} onClose={() => setAccountOpen(false)} />
      {/* Open settings stands with Done in the sheet's own button row (the same gap as every sheet). */}
      <Sheet
        open={langOpen}
        onClose={() => setLangOpen(false)}
        title={t('Language')}
        closeLabel={t('Done')}
        action={isNative ? <BigButton onClick={() => toNative({ type: 'settings' })}>{t('Open settings')}</BigButton> : undefined}
      >
        <p className="lead">{t('prost uses your phone’s language: {lang}.', { lang: language })}</p>
        <p className="fine-print">{t('To change it, change your phone’s language.')}</p>
      </Sheet>

      <Sheet open={iconsOpen} onClose={() => setIconsOpen(false)} title={t('App icon')} closeLabel={t('Done')}>
        <IconPicks current={icons.current} />
      </Sheet>
    </main>
  );
}

/** Whose home screen it is, its wallpaper, and back to the first order. */
function HomeSettings() {
  const { settings, updateSettings } = useApp();
  return (
    <div className="settings-list">
      <div className="setting-row">
        <span className="setting-emoji" aria-hidden="true"><RowIcon name="phone" /></span>
        <span className="setting-text">
          <span className="setting-label">{t('Phone')}</span>
        </span>
        <Choice label={t('Phone')} value={settings.phone ?? 'auto'} options={PHONES} onPick={(phone) => updateSettings({ phone })} />
      </div>
      <WallpaperRow />
      <ResetHomeRow />
    </div>
  );
}
