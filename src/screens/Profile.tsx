import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { GameGlyph } from '../home/AppIcon';
import Avatar from '../components/Avatar';
import PhotoCrop from '../components/PhotoCrop';
import { CloseIcon } from '../components/Icons';
import TopBar from '../components/TopBar';
import { findGame } from '../games/registry';
import { RANK_ICON, RANK_NAME } from '../games/president/ranks';
import type { Rank } from '../games/president/logic';
import { t } from '../i18n';
import { buzz, sfx } from '../lib/fx';
import { reducedMotion } from '../lib/cardFly';
import { EASE_OUT } from '../lib/listMotion';
import { keepHd, loadImage, releaseImage, sharp } from '../lib/photo';
import { backTo, navigate, paths } from '../lib/router';
import { unfill } from '../lib/noAutofill';
import { loadStats, resetStats } from '../lib/stats';
import { useProfile } from '../net/profile';
import { COLOR_NAMES, PLAYER_COLORS } from '../state/AppState';
import Glyph from '../components/Glyph';
import { ProfileBadges } from '../hub/Achievements';
import LongStats from '../hub/LongStatsView';
import MyVerifiedStats from '../hub/VerifiedStats';

const RANKS: Rank[] = ['president', 'vice', 'citizen', 'vice-arschloch', 'arschloch'];

/** This phone's own profile: name, photo or emoji, colour (what the others see in a room), and its numbers. */
export default function Profile({ onBack = () => navigate(backTo(paths.home)) }: { onBack?: () => void } = {}) {
  const { profile, setName, setColor, setPhoto } = useProfile();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [stats, setStats] = useState(loadStats);
  const [confirmReset, setConfirmReset] = useState(false);
  useEffect(() => {
    if (!confirmReset) return;
    const timeout = setTimeout(() => setConfirmReset(false), 3000);
    return () => clearTimeout(timeout);
  }, [confirmReset]);
  // A picked photo, waiting for its part to be chosen.
  const [cropping, setCropping] = useState<HTMLImageElement | null>(null);
  // A new photo (or none) fades in where the old one was, instead of swapping in one frame.
  const avatar = useRef<HTMLButtonElement>(null);
  const shownPhoto = useRef(profile.photo);
  useLayoutEffect(() => {
    if (shownPhoto.current === profile.photo) return;
    shownPhoto.current = profile.photo;
    const el = avatar.current?.firstElementChild;
    if (el && !reducedMotion() && typeof el.animate === 'function') el.animate([{ opacity: 0, transform: 'scale(0.96)' }, { opacity: 1, transform: 'none' }], { duration: 250, easing: EASE_OUT });
  }, [profile.photo]);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setFailed(false);
    try {
      setCropping(await loadImage(f));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  };
  const closeCrop = () => {
    if (cropping) releaseImage(cropping);
    setCropping(null);
  };

  const games = Object.entries(stats.played)
    .map(([id, n]) => ({ game: findGame(id), n }))
    .filter((x) => x.game && x.n > 0)
    .sort((a, b) => b.n - a.n);
  const total = games.reduce((sum, x) => sum + x.n, 0);
  const rounds = RANKS.reduce((sum, r) => sum + (stats.ranks[r] ?? 0), 0);

  return (
    <main className="screen profile-page">
      {/* Back and title stay at the top while the page scrolls under them. */}
      <div className="screen-head">
        <TopBar onBack={onBack} />
        <h1 className="large-title">{t('Your profile')}</h1>
      </div>
      <p className="lead">{t('What the others see when you play together in a room. It stays on this phone.')}</p>

      <section className="profile-card">
        {/* Tap the picture to change it (a photo), as the button under it does. */}
        <button
          ref={avatar}
          type="button"
          className={`profile-avatar${busy ? ' busy' : ''}`}
          style={{ '--chip': profile.color } as CSSProperties}
          onClick={() => file.current?.click()}
          disabled={busy}
          aria-label={profile.photo ? t('New photo') : t('Add a photo')}
        >
          <Avatar name={profile.name} color={profile.color} photo={sharp(profile.photo)} />
        </button>
        <div className="profile-buttons">
          <button type="button" className="chip" onClick={() => file.current?.click()} disabled={busy}>
            {profile.photo ? t('New photo') : t('Add a photo')}
          </button>
          {profile.photo && (
            <button type="button" className="chip chip-remove" onClick={() => setPhoto(undefined)}>
              <span className="chip-x">
                <CloseIcon />
              </span>
              {t('Remove photo')}
            </button>
          )}
        </div>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
        {failed && <p className="notice bad">{t('That picture didn’t work. Try another one.')}</p>}

        <label className="me-field profile-name" htmlFor="profile-nick">
          <span className="me-label">{unfill(t('Your name'))}</span>
          <input
            id="profile-nick"
            type="search"
            name="prost-nick"
            className="me-input"
            value={profile.name}
            maxLength={18}
            placeholder={unfill(t('Type your name'))}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            autoCapitalize="words"
            enterKeyHint="done"
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        {/* The colour is the circle behind the letter: a photo covers it, so there's nothing to pick. */}
        {!profile.photo && (
          <div className="profile-colors" role="radiogroup" aria-label={t('Colour')}>
            {PLAYER_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={profile.color === c}
                aria-label={t(COLOR_NAMES[c] ?? c)}
                className={`profile-color${profile.color === c ? ' active' : ''}`}
                style={{ '--chip': c } as CSSProperties}
                onClick={() => {
                  setColor(c);
                  buzz(8);
                }}
              />
            ))}
          </div>
        )}
      </section>

      <h2 className="section-title">{t('Your stats')}</h2>
      <div className="profile-stats">
        <div className="stat-tile">
          <span className="stat-num">{total}</span>
          <span className="stat-label">{t('Games played')}</span>
        </div>
        {games[0] && (
          <div className="stat-tile">
            <span className="stat-num">
              <GameGlyph game={games[0].game!} />
            </span>
            <span className="stat-label">{t('Favourite: {game}', { game: t(games[0].game!.name) })}</span>
          </div>
        )}
        <div className="stat-tile">
          <span className="stat-num">{stats.sips.drunk}</span>
          <span className="stat-label">{t('Sips drunk')}</span>
        </div>
        <div className="stat-tile">
          <span className="stat-num">{stats.sips.given}</span>
          <span className="stat-label">{t('Sips handed out')}</span>
        </div>
      </div>
      {total === 0 && <p className="fine-print">{t('Play a few games: your numbers show up here.')}</p>}

      {games.length > 0 && (
        <ul className="profile-games">
          {games.slice(0, 5).map(({ game, n }) => (
            <li key={game!.id}>
              <span className="profile-game-emoji">
                <GameGlyph game={game!} />
              </span>
              <span className="profile-game-name">{t(game!.name)}</span>
              <span className="profile-game-n">{t('{n}×', { n })}</span>
            </li>
          ))}
        </ul>
      )}

      {rounds > 0 && (
        <>
          <h2 className="section-title">{t('President')}</h2>
          <ul className="profile-games">
            {RANKS.filter((r) => stats.ranks[r]).map((r) => (
              <li key={r}>
                <span className="profile-game-emoji">
                  <Glyph name={RANK_ICON[r]} />
                </span>
                <span className="profile-game-name">{t(RANK_NAME[r])}</span>
                <span className="profile-game-n">{t('{n}×', { n: stats.ranks[r] })}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {(stats.lost.arschloch ?? 0) > 0 && (
        <ul className="profile-games">
          <li>
            <span className="profile-game-emoji">💩</span>
            <span className="profile-game-name">{t('Ended up the Fool')}</span>
            <span className="profile-game-n">{t('{n}×', { n: stats.lost.arschloch })}</span>
          </li>
        </ul>
      )}
      <p className="fine-print">{t('Sips are counted in the games that know who drinks (President and Fool, so far).')}</p>

      <MyVerifiedStats />

      <ProfileBadges />
      <LongStats />

      {total > 0 && (
        <button
          type="button"
          className="text-btn bad profile-reset"
          onClick={() => {
            if (!confirmReset) return setConfirmReset(true);
            resetStats();
            setStats(loadStats());
            setConfirmReset(false);
          }}
        >
          {confirmReset ? t('Tap again to reset your stats') : t('Reset stats')}
        </button>
      )}
      {cropping && (
        <PhotoCrop
          img={cropping}
          onCancel={closeCrop}
          onDone={(photo, hd) => {
            keepHd(photo, hd);
            setPhoto(photo);
            sfx.pop();
            closeCrop();
          }}
        />
      )}
    </main>
  );
}
