import { useState } from 'react';
import { t } from '../i18n';
import { load, save } from '../lib/storage';
import { unlocked, type FeatureId } from './catalog';
import { Locked } from './PremiumLock';
import { useEntitlements } from './store';
import { TOUR_GAMES } from './tournament';
import { outdated } from '../net/protocol';
import type { Member } from '../net/protocol';

/** A game's setting kept for next time (checked again against Premium whenever a game starts). */
export function useStored<T>(key: string, clean: (raw: unknown) => T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => clean(load<unknown>(key, null)));
  return [
    value,
    (v: T) => {
      setValue(v);
      save(key, v);
    },
  ];
}

/** Is this feature unlocked right now (re-renders when Premium changes)? */
export function useMay() {
  const owned = useEntitlements();
  return (id: FeatureId) => unlocked(id, owned);
}

/** The modes of a game: the first one free, the others Premium (locked but on show). */
export function ModeSeg<M extends string>({ value, modes, feature, onPick }: { value: M; modes: { id: M; name: string }[]; feature: FeatureId; onPick: (m: M) => void }) {
  const may = useMay();
  return (
    <div className="seg" role="radiogroup" aria-label={t('Mode')}>
      {modes.map((m, i) =>
        i === 0 || may(feature) ? (
          <button key={m.id} type="button" role="radio" aria-checked={value === m.id} className={`seg-btn${value === m.id ? ' active' : ''}`} onClick={() => onPick(m.id)}>
            <span className="seg-main">{m.name}</span>
          </button>
        ) : (
          <Locked key={m.id} feature={feature} locked className="seg-btn" label={m.name}>
            <span className="seg-main">{m.name}</span>
          </Locked>
        ),
      )}
    </div>
  );
}

/** A tournament over 3, 5 or 7 games (0: a single game). Premium. */
export function TourSeg({ value, feature, unit, onPick }: { value: number; feature: FeatureId; unit: 'games' | 'rounds'; onPick: (n: number) => void }) {
  const may = useMay();
  if (!may(feature))
    return (
      <Locked feature={feature} locked className="preset-locked">
        <span className="preset-locked-title">{t('Tournament')}</span>
      </Locked>
    );
  return (
    <div className="nf-opt wrap" role="radiogroup" aria-label={t('Tournament')}>
      <span className="nf-opt-label">{t('Tournament')}</span>
      {[0, ...TOUR_GAMES].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} className={`nf-pill${value === n ? ' on' : ''}`} onClick={() => onPick(n)}>
          {n === 0 ? t('Off') : unit === 'games' ? t('{n} games', { n }) : t('{n} rounds', { n })}
        </button>
      ))}
    </div>
  );
}

/** Custom rules picked, but a phone in the room has an older app: the game is played classic (said here). */
export function OldPhones({ members, custom }: { members: Pick<Member, 'caps' | 'name'>[]; custom: boolean }) {
  const old = outdated(members);
  if (!custom || !old.length) return null;
  return <p className="notice">{t('{names} need the newest prost! for your own rules. Until they update, this game is played with the classic rules.', { names: old.map((m) => m.name).join(', ') })}</p>;
}

/** Tournament standings: seats by score (best first), leaders marked. */
export function Standings({ names, score, best, played, games, unit }: { names: string[]; score: number[]; best: 'high' | 'low'; played: number; games: number; unit: (n: number) => string }) {
  const top = best === 'high' ? Math.max(...score) : Math.min(...score);
  const order = names.map((name, i) => ({ name, i, n: score[i] ?? 0 })).sort((a, b) => (best === 'high' ? b.n - a.n : a.n - b.n));
  return (
    <section className="panel tour-standings">
      <h3 className="section-title">{played >= games ? t('Tournament over') : t('Tournament: {n} of {of}', { n: played, of: games })}</h3>
      <ol className="tour-list">
        {order.map((x) => (
          <li key={x.i} className={x.n === top ? 'lead' : ''}>
            <span>{x.name}</span>
            <strong>{unit(x.n)}</strong>
          </li>
        ))}
      </ol>
    </section>
  );
}
