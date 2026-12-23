import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import Dice, { fill } from '../components/Dice';
import Glyph from '../components/Glyph';
import Sheet from '../components/Sheet';
import { GAMES } from '../games/registry';
import { t } from '../i18n';
import { navigate, paths } from '../lib/router';
import { usePersistentState } from '../lib/storage';
import { cloudOn } from '../net/cloud';
import { achievements, fetchAchievements, wornTitle, type AchievementState, type ServerAchievements } from '../progress/achievements';
import { HubPage, HubRow, HubSection } from './HubPage';

// The server's last answer, for this run of the app only: kept in memory, never in storage.
let last: ServerAchievements | null = null;

/** Achievements as the server worked them out (asked when the page opens); null until it answered. */
export function useAchievements() {
  const [server, setServer] = useState(last);
  useEffect(() => {
    if (!cloudOn) return;
    let on = true;
    fetchAchievements().then(
      (s) => {
        last = s;
        if (on) setServer(s);
      },
      () => {},
    );
    return () => {
      on = false;
    };
  }, []);
  const list = useMemo(() => achievements(server, GAMES.length), [server]);
  return Object.assign(list, { checked: server !== null });
}

/** The title worn (an achievement id), kept on this phone. */
export const useTitle = () => usePersistentState<string | null>('title', null, (raw) => (typeof raw === 'string' ? raw : null));

/** "+75 XP", "+100" and the die, or both. */
const rewardText = (r: { xp: number | null; coins: number | null }) =>
  fill([r.xp && '{xp}', r.coins && '{dice}'].filter(Boolean).join(' · '), { xp: t('+{n} XP', { n: r.xp ?? 0 }), dice: <Dice n={r.coins ?? 0} sign size="compact" /> });

function Badge({ a }: { a: AchievementState }) {
  return (
    <li className={`badge${a.done ? ' done' : ''}`}>
      <span className="badge-icon" aria-hidden="true">
        <Glyph name={a.glyph} />
      </span>
      <span className="badge-text">
        <span className="badge-name">{t(a.name)}</span>
        <span className="badge-desc">{t(a.desc)}</span>
        {a.needsLink && !a.done && <span className="badge-desc">{t('Needs an account linked to Apple or Google (Settings, Account).')}</span>}
        {a.reward && <span className="badge-desc badge-reward">{rewardText(a.reward)}</span>}
        {!a.done && (
          <span className="badge-bar" role="progressbar" aria-valuemin={0} aria-valuemax={a.target} aria-valuenow={a.now} aria-label={t('{n} of {all}', { n: a.now, all: a.target })}>
            <span style={{ '--p': `${(a.now / a.target) * 100}%` } as CSSProperties} />
          </span>
        )}
      </span>
      <span className="badge-state">{a.done ? t('Unlocked') : t('{n} of {all}', { n: a.now, all: a.target })}</span>
    </li>
  );
}

/** #/hub/achievements: every achievement, unlocked first. Free for everyone. */
export default function AchievementsPage() {
  const list = useAchievements();
  const done = list.filter((a) => a.done).length;
  return (
    <HubPage title={t('Achievements')} lead={t('Unlocked by playing: games finished, games tried, big crews and game nights. Never anything about drinking.')}>
      <HubSection title={t('{n} of {all} unlocked', { n: done, all: list.length })} note={list.checked ? undefined : t('Achievements are checked online, from games finished while connected.')}>
        <ul className="badge-list">
          {[...list].sort((a, b) => Number(b.done) - Number(a.done)).map((a) => (
            <Badge key={a.id} a={a} />
          ))}
        </ul>
      </HubSection>
    </HubPage>
  );
}

/** My Profile: the badges unlocked, and the title worn. */
export function ProfileBadges() {
  const list = useAchievements();
  const [title, setTitle] = useTitle();
  const [picking, setPicking] = useState(false);
  const done = list.filter((a) => a.done);
  const worn = wornTitle(title, list);
  return (
    <HubSection title={t('Badges')}>
      {done.length > 0 && (
        <ul className="badge-row" aria-label={t('Badges')}>
          {done.map((a) => (
            <li key={a.id} className="badge-icon" title={t(a.name)}>
              <Glyph name={a.glyph} />
              <span className="sr-only">{t(a.name)}</span>
            </li>
          ))}
        </ul>
      )}
      <HubRow icon="medal" label={t('Achievements')} hint={t('{n} of {all} unlocked', { n: done.length, all: list.length })} onClick={() => navigate(paths.hub('achievements'), paths.hub('profile'))} />
      <HubRow icon="crown" label={t('Title')} hint={worn ? t(worn.title) : done.length ? t('None') : t('Unlock an achievement to wear its title')} onClick={done.length ? () => setPicking(true) : undefined} />
      <Sheet open={picking} onClose={() => setPicking(false)} title={t('Title')} closeLabel={t('Done')}>
        <div className="settings-list" role="radiogroup" aria-label={t('Title')}>
          {[null, ...done].map((a) => (
            <button
              key={a?.id ?? 'none'}
              type="button"
              role="radio"
              aria-checked={(worn?.id ?? null) === (a?.id ?? null)}
              className={`setting-row${(worn?.id ?? null) === (a?.id ?? null) ? ' on' : ''}`}
              onClick={() => {
                setTitle(a?.id ?? null);
                setPicking(false);
              }}
            >
              <span className="setting-text">
                <span className="setting-label">{a ? t(a.title) : t('None')}</span>
                {a && <span className="setting-hint">{t(a.name)}</span>}
              </span>
            </button>
          ))}
        </div>
      </Sheet>
    </HubSection>
  );
}
