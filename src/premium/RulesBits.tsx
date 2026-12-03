import { useState, type ReactNode } from 'react';
import Collection from './Collection';
import PresetShelf from './PresetShelf';
import { savePreset, type PresetSpec } from './presets';
import type { CosmeticCategory } from './cosmetics';
import { t } from '../i18n';
import { load, save } from '../lib/storage';
import { unlocked, type FeatureId } from './catalog';
import { Locked } from './PremiumLock';
import { useEntitlements } from './store';
import { joinTour, splitTour, TOUR_GAMES, withTour } from './tournament';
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
export function ModeSeg<M extends string>({ value, modes, feature, onPick, stack }: { value: M; modes: { id: M; name: string }[]; feature: FeatureId; onPick: (m: M) => void; stack?: boolean }) {
  const may = useMay();
  return (
    <div className={stack ? 'seg stack' : 'seg'} role="radiogroup" aria-label={t('Mode')}>
      {modes.map((m, i) =>
        i === 0 || may(feature) ? (
          <button key={m.id} type="button" role="radio" aria-checked={value === m.id} className={`seg-btn${value === m.id ? ' active' : ''}`} onClick={() => onPick(m.id)}>
            <span className="seg-main">{m.name}</span>
          </button>
        ) : (
          <Locked key={m.id} feature={feature} locked radio className="seg-btn" label={m.name}>
            <span className="seg-main">{m.name}</span>
          </Locked>
        ),
      )}
    </div>
  );
}

/** Tournaments are switched off in every game. */
export const TOURNAMENTS_OFF = true;

/** A tournament over 3, 5 or 7 games (0: a single game). Premium. */
export function TourSeg({ value, feature, unit, onPick }: { value: number; feature: FeatureId; unit: 'games' | 'rounds'; onPick: (n: number) => void }) {
  const may = useMay();
  // Tournaments are off in every game (owner's decision): the control is not shown, and setups never carry one.
  if (TOURNAMENTS_OFF) return null;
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
export function OldPhones({ members, custom, cap }: { members: Pick<Member, 'caps' | 'name'>[]; custom: boolean; cap?: string }) {
  const old = outdated(members, cap);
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

/**
 * A Premium rules section: the game's own controls and the presets of those rules (pick, make
 * from what's set now, change, share); locked for free players with what it would offer.
 */
export function RulesBlock<T extends object>({
  title,
  feature,
  locked,
  spec,
  picked,
  current,
  tour,
  onPick,
  children,
}: {
  title: string;
  feature: FeatureId;
  /** What it offers, shown on the lock (already translated). */
  locked: string;
  spec: PresetSpec<T> & { game: string; kind: string };
  picked?: string;
  /** What is set now: saved as a new preset with New. */
  current: T;
  /** The tournament length picked now: saved in a new preset beside the rules (a picked one brings its own). */
  tour?: number;
  /** `tour`: the picked preset's tournament length (undefined: an older preset, keep the one picked now). */
  onPick: (data: T, id?: string, tour?: number) => void;
  children: ReactNode;
}) {
  const may = useMay();
  const shelfSpec = tour == null ? spec : withTour(spec);
  const pick = (data: T, id: string) => {
    const x = splitTour(data);
    onPick(x.rules, id, x.tour);
  };
  return (
    <section className="section">
      <h3 className="section-title">{title}</h3>
      {may(feature) ? (
        <>
          {children}
          <PresetShelf
            feature={feature}
            spec={shelfSpec}
            picked={picked}
            title={t('Rule sets')}
            onPick={(p) => pick(p.data, p.id)}
            onEdit={(p) => {
              if (p) return pick(p.data, p.id);
              const id = `rules-${Date.now().toString(36)}`;
              if (savePreset({ v: 1, id, game: spec.game, kind: spec.kind, name: t('Our rules'), data: tour == null ? current : joinTour(current, tour), updatedAt: Date.now() })) onPick(current, id, tour);
            }}
          />
        </>
      ) : (
        <Locked feature={feature} locked className="preset-locked">
          <span className="preset-locked-title">{locked}</span>
        </Locked>
      )}
    </section>
  );
}

/** The card and table looks of a card game (card backs and tables, from the shared collection). */
export function LooksButton({ categories = ['card-back', 'table'], title }: { categories?: CosmeticCategory[]; title?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="text-btn nf-looks" onClick={() => setOpen(true)}>
        {title ?? t('Cards & table')}
      </button>
      <Collection open={open} onClose={() => setOpen(false)} categories={categories} title={title ?? t('Cards & table')} />
    </>
  );
}

/** What the host picked for the next game: the rules, the preset they came from, and a tournament (0: none). */
export interface Setup<R> {
  rules: R;
  id?: string;
  tour: number;
}

/** A stored setup checked again: the game's own rule check, a known tournament length. */
export const setupCleaner =
  <R,>(clean: (raw: unknown) => R) =>
  (raw: unknown): Setup<R> => {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Setup<unknown>>;
    return { rules: clean(r.rules), id: typeof r.id === 'string' ? r.id : undefined, tour: !TOURNAMENTS_OFF && TOUR_GAMES.includes(r.tour as number) ? (r.tour as number) : 0 };
  };
