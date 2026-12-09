import { useState, type CSSProperties } from 'react';
import BigButton from '../../components/BigButton';
import Alert from '../../components/Alert';
import Glyph from '../../components/Glyph';
import Sheet from '../../components/Sheet';
import { ChevronIcon } from '../../components/Icons';
import Stepper from '../../components/Stepper';
import { t } from '../../i18n';
import { userText } from '../../i18n/store';
import { storeSafe } from '../../lib/native';
import { load, save } from '../../lib/storage';
import { Locked } from '../../premium/PremiumLock';
import PresetShelf from '../../premium/PresetShelf';
import { savePreset } from '../../premium/presets';
import { LooksButton, ModeSeg, useMay, useStored } from '../../premium/RulesBits';
import { newQuiz, picked, TYPES, type Kind, type Quiz, type Side } from './logic';
import { allowedQuiz, CLASSIC_QUIZ, cleanQuiz, FREE, type QuizRules } from './premium';
import { QUESTIONS, type Level, type Question, type Topic } from './questions';

/** A question of your own: one text (shown as typed, store-safe), its answer, a category of your own, a level. */
export interface OwnQuestion {
  id: string;
  q: string;
  a: string;
  cat: string;
  level: Level;
  /** Left out of the quiz for now (kept in the list). */
  off?: boolean;
}

interface Setup {
  cats: Topic[];
  kinds: Kind[];
  levels: Level[];
  count: number;
  rules: QuizRules;
  own: OwnQuestion[];
  /** Play your own questions too. */
  useOwn: boolean;
  id?: string;
}

const CATEGORIES: Topic[] = ['general', 'film', 'sports', 'entertainment', 'history', 'geography', 'science', 'food', 'gaming', 'art', 'myth', 'trash', 'decades'];
const PACK_TOPICS: Topic[] = ['couples', 'party'];
const KINDS: Kind[] = ['classic', ...TYPES];
const LEVEL_IDS: Level[] = [1, 2, 3, 4];
const OWN_KEY = 'pub-quiz:own-questions';
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function cleanSetup(raw: unknown): Setup {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Setup, unknown>>;
  const list = <T,>(v: unknown, all: T[], d: T[]) => {
    const x = Array.isArray(v) ? all.filter((a) => (v as unknown[]).includes(a)) : d;
    return x.length ? x : d;
  };
  const own = (Array.isArray(r.own) ? r.own : [])
    .map((o): OwnQuestion | null => {
      const x = o as Partial<Record<keyof OwnQuestion, unknown>>;
      const id = typeof x?.id === 'string' ? x.id.replace(/[^a-z0-9-]/gi, '').slice(0, 24) : '';
      const q = str(x?.q, 200);
      const a = str(x?.a, 100);
      return id && q && a ? { id, q, a, cat: str(x?.cat, 24), level: LEVEL_IDS.includes(x?.level as Level) ? (x!.level as Level) : 1, ...(x?.off === true ? { off: true } : {}) } : null;
    })
    .filter((o): o is OwnQuestion => !!o)
    .slice(0, 200);
  return {
    cats: list(r.cats, [...CATEGORIES, ...PACK_TOPICS], CATEGORIES),
    kinds: list(r.kinds, KINDS, KINDS),
    levels: list(r.levels, LEVEL_IDS, [1, 2]),
    count: typeof r.count === 'number' && Number.isInteger(r.count) ? Math.min(50, Math.max(0, r.count)) : 0,
    rules: cleanQuiz(r.rules),
    own,
    useOwn: r.useOwn === true,
    ...(typeof r.id === 'string' ? { id: r.id } : {}),
  };
}

/** Text someone typed, as this app may show it. */
export const typedQ = (text: string) => userText(text, t('A question of your own'), storeSafe);
const SPEC = { game: 'pub-quiz', kind: 'quiz', data: (raw: unknown) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? (({ id: _x, ...s }) => ({ ...s, own: s.own.map((o) => ({ ...o, q: typedQ(o.q), a: typedQ(o.a), cat: o.cat && typedQ(o.cat) })) }))(cleanSetup(raw)) : null) };
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/**
 * Everything a quiz is set up with: categories, question types and levels (the free subset, the
 * rest Premium), and the Premium extras (modes, settings, questions of your own, saved quizzes,
 * looks). `start` checks Premium as the quiz begins.
 */
export function useQuizSetup(names: { topic: (t: Topic) => string; kind: (k: Kind) => string; level: (l: Level) => string }) {
  const may = useMay();
  // The questions you wrote live under a key of their own: the setup is forgotten when the game is
  // left (lib/storage.ts forgetSetups), the questions never are. An older setup's questions are kept.
  const [setup, storeSetup] = useStored<Setup>('pub-quiz:setup', (raw) => {
    const s = cleanSetup(raw);
    return s.own.length ? s : { ...s, own: cleanSetup({ own: load<unknown>(OWN_KEY, []) }).own };
  });
  const setSetup = (next: Setup) => {
    storeSetup(next);
    save(OWN_KEY, next.own);
  };
  const [open, setOpen] = useState<'cats' | 'kinds' | 'own' | null>(null);
  const [editing, setEditing] = useState<OwnQuestion | null>(null);
  const [dropping, setDropping] = useState<OwnQuestion | null>(null);
  const all = may('pub-quiz.all');
  const set = (x: Partial<Setup>) => setSetup({ ...setup, id: undefined, ...x });
  const flip = <T,>(key: 'cats' | 'kinds' | 'levels', v: T) => {
    const cur = setup[key] as unknown as T[];
    set({ [key]: cur.includes(v) ? (cur.length > 1 ? cur.filter((y) => y !== v) : cur) : [...cur, v] } as Partial<Setup>);
  };
  /** A chip: free, or locked (opens the paywall) without the feature. */
  const chip = <T extends string | number>(key: 'cats' | 'kinds' | 'levels', v: T, label: string, free: boolean, feature: 'pub-quiz.all' | 'pub-quiz.packs' = 'pub-quiz.all', i = 0) =>
    free || may(feature) ? (
      <button key={String(v)} type="button" className={`chip${(setup[key] as unknown as T[]).includes(v) ? ' active' : ''}`} style={{ '--i': i } as CSSProperties} aria-pressed={(setup[key] as unknown as T[]).includes(v)} onClick={() => flip(key, v)}>
        {label}
      </button>
    ) : (
      <Locked key={String(v)} feature={feature} locked className="chip" label={label} style={{ '--i': i } as CSSProperties}>
        {label}
      </Locked>
    );

  // What may be played now (Premium checked at the start, too).
  const live = {
    cats: setup.cats.filter((c) => (PACK_TOPICS.includes(c) ? may('pub-quiz.packs') : all || FREE.topics.includes(c))),
    kinds: setup.kinds.filter((k) => all || FREE.kinds.includes(k)),
    levels: setup.levels.filter((l) => all || FREE.levels.includes(l)),
    own: may('pub-quiz.editor') && setup.useOwn ? setup.own.filter((o) => !o.off) : [],
  };
  // A Premium part the group chose (with Premium, or from a loaded quiz), not the untouched default:
  // every category and question type is in a new setup, and a free player can't change the locked ones.
  const lockedOf = <T,>(picked: T[], free: T[], everything: T[]) => {
    const locked = everything.filter((x) => !free.includes(x));
    const on = locked.filter((x) => picked.includes(x));
    return on.length > 0 && on.length < locked.length;
  };
  const pickedLocked = lockedOf(setup.cats.filter((c) => !PACK_TOPICS.includes(c)), FREE.topics, CATEGORIES) || lockedOf(setup.kinds, FREE.kinds, KINDS) || setup.levels.some((l) => !FREE.levels.includes(l));
  const ownQuestions: Question[] = live.own.map((o) => ({ topic: 'general', level: o.level, q: { de: o.q, en: o.q }, a: { de: o.a, en: o.a }, own: true, ...(o.cat ? { cat: o.cat } : {}) }));
  const levels = live.levels.length ? live.levels : FREE.levels;
  const keepBase = picked(live.cats.length ? live.cats : FREE.topics, live.kinds.length ? live.kinds : FREE.kinds);
  const keep = (q: Question) => ownQuestions.includes(q) || keepBase(q);
  const pool = [...QUESTIONS, ...ownQuestions];
  const available = pool.filter((q) => (ownQuestions.includes(q) || levels.includes(q.level)) && keep(q)).length;
  const count = may('pub-quiz.settings') ? setup.count : 0;

  const start = (sides: Side[]): Quiz => {
    const rules = allowedQuiz(setup.rules, may);
    const own = new Set(ownQuestions);
    return newQuiz(sides, levels, count, pool, (q) => (own.has(q) ? true : keep(q)), JSON.stringify(rules) === JSON.stringify(CLASSIC_QUIZ) ? undefined : rules, ownQuestions);
  };

  const row = (label: string, hint: string, key: 'cats' | 'kinds') => (
    <button type="button" className="setting-row" onClick={() => setOpen(key)}>
      <span className="setting-text">
        <span className="setting-label">{label}</span>
        <span className="setting-hint">{hint}</span>
      </span>
      <span className="look-chevron" aria-hidden="true">
        <ChevronIcon />
      </span>
    </button>
  );

  const pickView = (
    <>
      <div className="settings-list pq-pick">
        {row(t('Categories'), live.cats.map(names.topic).join(', '), 'cats')}
        {row(t('Question types'), live.kinds.map(names.kind).join(', '), 'kinds')}
      </div>
      {/* Where the free quiz ends (the first release's boundary: docs/PREMIUM_RELEASE_NOTES.md). */}
      {!all && <p className="fine-print">{t('Free: General knowledge, Geography, History, Sports, Film & TV and Music & stars, classic questions, Easy and Medium. The other categories, question types and the Hard and Impossible levels are Premium.')}</p>}
      {!all && pickedLocked && (
        <p className="notice">{t('Your saved pick includes Premium categories, question types or levels: the free part of it is played.')}</p>
      )}
      <Sheet open={open === 'cats'} onClose={() => setOpen(null)} title={t('Categories')} closeLabel={t('Done')}>
        <div className="pq-chips" style={{ '--n': CATEGORIES.length + PACK_TOPICS.length } as CSSProperties}>
          {CATEGORIES.map((c, i) => chip('cats', c, names.topic(c), FREE.topics.includes(c), 'pub-quiz.all', i))}
          {PACK_TOPICS.map((c, i) => chip('cats', c, names.topic(c), false, 'pub-quiz.packs', CATEGORIES.length + i))}
        </div>
        {!live.kinds.includes('classic') && <p className="fine-print">{t('Categories only count for classic questions.')}</p>}
      </Sheet>
      <Sheet open={open === 'kinds'} onClose={() => setOpen(null)} title={t('Question types')} closeLabel={t('Done')}>
        <div className="pq-chips" style={{ '--n': KINDS.length } as CSSProperties}>{KINDS.map((k, i) => chip('kinds', k, names.kind(k), FREE.kinds.includes(k), 'pub-quiz.all', i))}</div>
      </Sheet>
    </>
  );

  const levelsView = <div className="pq-chips" style={{ '--n': LEVEL_IDS.length } as CSSProperties}>{LEVEL_IDS.map((l, i) => chip('levels', l, names.level(l), FREE.levels.includes(l), 'pub-quiz.all', i))}</div>;

  const r = setup.rules;
  const setRules = (x: Partial<QuizRules>) => set({ rules: { ...r, ...x } });
  const premiumView = (
    <>
      <section className="section">
        <h3 className="section-title">{t('Mode')}</h3>
        <ModeSeg
          value={may('pub-quiz.modes') ? r.mode : 'classic'}
          feature="pub-quiz.modes"
          modes={[
            { id: 'classic', name: t('Classic') },
            { id: 'sudden', name: t('Sudden Death') },
            { id: 'speed', name: t('Speed') },
            { id: 'wager', name: t('Wager') },
            { id: 'survival', name: t('Survival') },
          ]}
          onPick={(mode) => setRules({ mode })}
        />
        <p className="nf-opt-note on">
          {r.mode === 'sudden' && may('pub-quiz.modes')
            ? t('A wrong answer and you’re out. The last one in wins.')
            : r.mode === 'speed' && may('pub-quiz.modes')
              ? t('A clock on every question: when it runs out, the next question.')
              : r.mode === 'wager' && may('pub-quiz.modes')
                ? t('Buzz with a stake of 1, 2 or 3 points: right wins it, wrong loses it. Points only, never drinks.')
                : r.mode === 'survival' && may('pub-quiz.modes')
                  ? t('Three lives: a wrong answer costs one. Out of lives, out of the quiz.')
                  : t('The classic quiz.')}
        </p>
      </section>
      <section className="section">
        <h3 className="section-title">{t('Advanced settings')}</h3>
        {may('pub-quiz.settings') ? (
          <div className="panel nf-opts">
            <Stepper label={t('Questions')} value={setup.count} min={0} max={50} step={5} name={(n) => (n ? String(n) : '∞')} onChange={(n) => set({ count: n })} />
            <Stepper label={t('Points for a right answer')} value={r.points} min={1} max={3} name={String} onChange={(points) => setRules({ points })} />
            <Stepper label={t('Taken off for a wrong one')} value={r.penalty} min={0} max={2} name={String} onChange={(penalty) => setRules({ penalty })} />
            {r.mode === 'speed' && <Stepper label={t('Seconds per question')} value={r.seconds} min={10} max={60} step={5} name={String} onChange={(seconds) => setRules({ seconds })} />}
          </div>
        ) : (
          <Locked feature="pub-quiz.settings" locked className="preset-locked">
            <span className="preset-locked-title">{t('Question count, scoring, time')}</span>
          </Locked>
        )}
      </section>
      <section className="section">
        <h3 className="section-title">{t('Your own questions')}</h3>
        {may('pub-quiz.editor') ? (
          <div className="settings-list">
            <button type="button" role="switch" aria-checked={setup.useOwn} className={`setting-row${setup.useOwn ? ' on' : ''}`} onClick={() => set({ useOwn: !setup.useOwn })}>
              <span className="setting-text">
                <span className="setting-label">{t('Play my questions too')}</span>
                <span className="setting-hint">{t('{n} questions of your own', { n: setup.own.filter((o) => !o.off).length })}</span>
              </span>
              <span className="switch">
                <span className="switch-knob" />
              </span>
            </button>
            <button type="button" className="setting-row" onClick={() => setOpen('own')}>
              <span className="setting-text">
                <span className="setting-label">{t('My questions')}</span>
              </span>
            </button>
          </div>
        ) : (
          <Locked feature="pub-quiz.editor" locked className="preset-locked">
            <span className="preset-locked-title">{t('Write your own questions')}</span>
          </Locked>
        )}
      </section>
      <section className="section">
        <h3 className="section-title">{t('Saved quizzes')}</h3>
        <PresetShelf
          feature="pub-quiz.presets"
          spec={SPEC}
          picked={setup.id}
          title={t('Saved quizzes')}
          onPick={(p) => setSetup({ ...p.data, id: p.id })}
          onEdit={(p) => {
            if (p) return setSetup({ ...p.data, id: p.id });
            const id = `quiz-${newId()}`;
            const { id: _old, ...data } = setup;
            if (savePreset({ v: 1, id, game: 'pub-quiz', kind: 'quiz', name: t('Our quiz'), data, updatedAt: Date.now() })) setSetup({ ...setup, id });
          }}
        />
      </section>
      <LooksButton categories={['quiz']} title={t('Quiz designs')} />
      <Sheet open={open === 'own'} onClose={() => setOpen(null)} tall title={t('My questions')} closeLabel={t('Done')}>
        {setup.own.length ? (
          <ul className="preset-list" aria-label={t('My questions')}>
            {setup.own.map((o) => (
              <li key={o.id} className={`preset-row pq-own-row${o.off ? ' off' : ''}`}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!o.off}
                  className={`pq-own-toggle${o.off ? '' : ' on'}`}
                  aria-label={t('Play “{q}”', { q: typedQ(o.q) })}
                  onClick={() => set({ own: setup.own.map((x) => (x.id === o.id ? { ...x, off: !x.off || undefined } : x)) })}
                >
                  <span className="switch">
                    <span className="switch-knob" />
                  </span>
                </button>
                <span className="preset-pick pq-own-text">
                  {typedQ(o.q)}
                  {o.cat && <small className="deck-cat"> · {typedQ(o.cat)}</small>}
                </span>
                <button type="button" className="preset-act" aria-label={t('Edit {name}', { name: typedQ(o.q) })} onClick={() => setEditing(o)}>
                  <Glyph name="pencil" />
                </button>
                <button type="button" className="preset-act" aria-label={t('Delete {name}', { name: typedQ(o.q) })} onClick={() => setDropping(o)}>
                  <Glyph name="trash" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="preset-empty">{t('No questions yet. Add your first one.')}</p>
        )}
        <button type="button" className="text-btn" disabled={setup.own.length >= 200} onClick={() => setEditing({ id: newId(), q: '', a: '', cat: '', level: 1 })}>
          {t('Add a question')}
        </button>
      </Sheet>
      {editing && (
        <Sheet
          open
          onClose={() => setEditing(null)}
          title={setup.own.some((o) => o.id === editing.id) ? t('Change the question') : t('New question')}
          closeLabel={t('Cancel')}
          action={
            <BigButton
              disabled={!editing.q.trim() || !editing.a.trim()}
              onClick={() => {
                const e = { ...editing, q: editing.q.trim(), a: editing.a.trim(), cat: editing.cat.trim() };
                const has = setup.own.some((o) => o.id === e.id);
                set({ own: has ? setup.own.map((o) => (o.id === e.id ? e : o)) : [...setup.own, e] });
                setEditing(null);
              }}
            >
              {t('Save')}
            </BigButton>
          }
        >
          <div className="nf-editor">
            <textarea className="friends-input preset-input kc-rule-text" value={editing.q} maxLength={200} rows={3} placeholder={t('The question')} aria-label={t('The question')} onChange={(e) => setEditing({ ...editing, q: e.target.value })} />
            <input className="friends-input preset-input" value={editing.a} maxLength={100} placeholder={t('The answer')} aria-label={t('The answer')} onChange={(e) => setEditing({ ...editing, a: e.target.value })} />
            <input className="friends-input preset-input" value={editing.cat} maxLength={24} placeholder={t('Category (optional)')} aria-label={t('Category (optional)')} onChange={(e) => setEditing({ ...editing, cat: e.target.value })} />
            <div className="nf-opt" role="radiogroup" aria-label={t('Level')}>
              <span className="nf-opt-label">{t('Level')}</span>
              {LEVEL_IDS.map((l) => (
                <button key={l} type="button" role="radio" aria-checked={editing.level === l} className={`nf-pill sm${editing.level === l ? ' on' : ''}`} onClick={() => setEditing({ ...editing, level: l })}>
                  {names.level(l)}
                </button>
              ))}
            </div>
            {setup.own.some((o) => o.id === editing.id) && (
              <button type="button" className="text-btn bad" onClick={() => setDropping(editing)}>
                {t('Delete this question')}
              </button>
            )}
          </div>
        </Sheet>
      )}
      {dropping && (
        <Alert
          title={t('Delete this question?')}
          text={typedQ(dropping.q)}
          action={t('Delete')}
          onConfirm={() => {
            set({ own: setup.own.filter((o) => o.id !== dropping.id) });
            if (editing?.id === dropping.id) setEditing(null);
            setDropping(null);
          }}
          onCancel={() => setDropping(null)}
        />
      )}
    </>
  );

  /** The classic quiz from the free questions only, of the ones picked (a phone with an older app in the room). */
  const freeOf = <T,>(picks: T[], free: T[]) => (picks.some((x) => free.includes(x)) ? picks.filter((x) => free.includes(x)) : free);
  const classic = (sides: Side[]): Quiz => newQuiz(sides, freeOf(live.levels, FREE.levels), count ? Math.min(count, 30) : 0, QUESTIONS, picked(freeOf(live.cats, FREE.topics), freeOf(live.kinds, FREE.kinds)));
  const premiumPicks = live.cats.some((c) => !FREE.topics.includes(c)) || live.kinds.some((k) => !FREE.kinds.includes(k)) || live.levels.some((l) => !FREE.levels.includes(l));

  return { pickView, levelsView, premiumView, start, classic, available, count, setCount: (n: number) => set({ count: n }), custom: JSON.stringify(allowedQuiz(setup.rules, may)) !== JSON.stringify(CLASSIC_QUIZ) || live.own.length > 0 || premiumPicks };
}
