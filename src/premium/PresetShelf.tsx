import { useRef, useState } from 'react';
import Alert from '../components/Alert';
import BigButton from '../components/BigButton';
import { cloudMessage } from '../components/CloudBits';
import Glyph from '../components/Glyph';
import Sheet from '../components/Sheet';
import { t, tx } from '../i18n';
import { userText } from '../i18n/store';
import { storeSafe } from '../lib/native';
import { cloudOn, fetchContent, groupCode, reportContent, shareContent } from '../net/cloud';
import type { FeatureId } from './catalog';
import { useFeature } from './catalog';
import { Locked } from './PremiumLock';
import { deletePreset, importPreset, listPresets, PresetError, renamePreset, savePreset, type Preset, type PresetSpec } from './presets';
import { shareOnce } from './shareOnce';

/** A name someone typed, as this app may show it (the store app's wording rules apply to it too). */
const shown = (name: string) => userText(name, t('A preset'), storeSafe);

type Shared = Parameters<typeof shareContent>[0];
/** One code per preset content this session: a double tap on Share never makes two. */
const shareCode = shareOnce((p: Shared) => shareContent(p), (p) => JSON.stringify([p.game, p.kind, p.v, p.name, p.data]));

/**
 * Report a preset loaded from a code: on success it is also deleted from this phone, and the
 * message says both; on failure nothing is deleted and the message says why.
 */
export async function reportPreset(code: string, id: string, report: (code: string, reason: string) => Promise<void> = reportContent, remove: (id: string) => void = deletePreset) {
  try {
    await report(code, 'inappropriate');
  } catch (e) {
    return { ok: false, title: t('Not reported'), text: cloudMessage(e) };
  }
  remove(id);
  return { ok: true, title: t('Reported'), text: t('Thanks, we’ll look at it. It’s also deleted from this phone.') };
}

interface ListProps {
  items: Preset<unknown>[];
  /** What the list holds, for screen readers (translated). */
  label?: string;
  picked?: string;
  /** A share is running: Share waits. */
  sharing?: boolean;
  onPick: (p: Preset<unknown>) => void;
  onEdit: (p: Preset<unknown>) => void;
  onRename: (p: Preset<unknown>) => void;
  onDelete: (p: Preset<unknown>) => void;
  /** Absent: no sharing (no backend). */
  onShare?: (p: Preset<unknown>) => void;
}

/** The saved presets, one row each: pick it, or change, rename, delete, share it. */
export function PresetList({ items, label, picked, sharing, onPick, onEdit, onRename, onDelete, onShare }: ListProps) {
  if (!items.length) return <p className="preset-empty">{t('Nothing saved yet. Make one, or load one a friend shared.')}</p>;
  // A list of rows (each with its own buttons), not a radiogroup: the picked one is a pressed button.
  return (
    <ul className="preset-list" aria-label={label ?? t('Saved')}>
      {items.map((p) => (
        <li key={p.id} className={`preset-row${picked === p.id ? ' on' : ''}`}>
          <button type="button" aria-pressed={picked === p.id} className="preset-pick" onClick={() => onPick(p)}>
            {shown(p.name)}
          </button>
          <button type="button" className="preset-act" aria-label={t('Edit {name}', { name: shown(p.name) })} onClick={() => onEdit(p)}>
            <Glyph name="pencil" />
          </button>
          <button type="button" className="preset-act" aria-label={t('Rename {name}', { name: shown(p.name) })} onClick={() => onRename(p)}>
            <Glyph name="text" />
          </button>
          {onShare && (
            <button type="button" className="preset-act" aria-label={t('Share {name}', { name: shown(p.name) })} disabled={sharing} onClick={() => onShare(p)}>
              <Glyph name="share" />
            </button>
          )}
          <button type="button" className="preset-act" aria-label={t('Delete {name}', { name: shown(p.name) })} onClick={() => onDelete(p)}>
            <Glyph name="trash" />
          </button>
        </li>
      ))}
    </ul>
  );
}

const PRESET_ERROR: Record<PresetError['kind'], string> = {
  version: tx('Made with a newer prost. Update the app to load it.'),
  game: tx('That code is for another game.'),
  shape: tx('That one can’t be played here.'),
};

/**
 * A game's saved presets of one kind, all in one place: pick, make, change, rename, delete, share
 * and load a friend's by its code. Making and changing is the game's own editor (`onEdit`, null:
 * a new one). Premium: free users see it, locked.
 */
export default function PresetShelf<T>({
  feature,
  spec,
  picked,
  onPick,
  onEdit,
  title,
  loadOnly,
}: {
  feature: FeatureId;
  spec: PresetSpec<T>;
  picked?: string;
  onPick: (p: Preset<T>) => void;
  onEdit: (p: Preset<T> | null) => void;
  /** Already translated. */
  title: string;
  /** A loaded one is only saved, not picked (picking starts the game: "Loaded", with Report, would be gone at once). */
  loadOnly?: boolean;
}) {
  const { unlocked } = useFeature(feature);
  const [, refresh] = useState(0);
  const [renaming, setRenaming] = useState<Preset<unknown> | null>(null);
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<Preset<unknown> | null>(null);
  const [loadOpen, setLoadOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ title: string; text: string; code?: string; report?: { code: string; id: string } } | null>(null);
  const items = listPresets(spec.game, spec.kind);
  const usable = (p: Preset<unknown>) => importPreset(p, spec);
  /** Which "Load" is still wanted: cancelled, a late answer does nothing. (Over the return below, as every hook: Premium comes and goes while this is on the screen.) */
  const wanted = useRef(0);

  if (!unlocked)
    return (
      <Locked feature={feature} locked className="preset-locked">
        <span className="preset-locked-title">{title}</span>
      </Locked>
    );

  const share = async (p: Preset<unknown>) => {
    setBusy(true);
    try {
      const shared = await shareCode({ game: p.game, kind: p.kind, v: p.v, name: p.name, data: p.data as object });
      setMessage({ title: t('Shared'), text: t('Friends load it with this code.'), code: shared });
    } catch (e) {
      setMessage({ title: t('Not shared'), text: cloudMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const load = async () => {
    const mine = ++wanted.current;
    setBusy(true);
    try {
      const got = await fetchContent(code);
      if (mine !== wanted.current) return;
      const p = importPreset(got, spec);
      if (!savePreset(p)) {
        setMessage({ title: t('Not loaded'), text: t('That’s the most this phone keeps. Delete one to load another.') });
        return;
      }
      setLoadOpen(false);
      setCode('');
      refresh((n) => n + 1);
      if (!loadOnly) onPick(p);
      setMessage({ title: t('Loaded'), text: t('“{name}” is saved on this phone.', { name: shown(p.name) }), report: { code, id: p.id } });
    } catch (e) {
      if (mine === wanted.current) setMessage({ title: t('Not loaded'), text: e instanceof PresetError ? t(PRESET_ERROR[e.kind]) : cloudMessage(e) });
    } finally {
      if (mine === wanted.current) setBusy(false);
    }
  };

  return (
    <div className="preset-shelf">
      <PresetList
        items={items}
        label={title}
        picked={picked}
        sharing={busy}
        onPick={(p) => {
          try {
            onPick(usable(p));
          } catch {
            setMessage({ title: t('Not loaded'), text: t(PRESET_ERROR.shape) });
          }
        }}
        onEdit={(p) => {
          try {
            onEdit(usable(p));
          } catch {
            setMessage({ title: t('Not loaded'), text: t(PRESET_ERROR.shape) });
          }
        }}
        onRename={(p) => {
          setName(shown(p.name));
          setRenaming(p);
        }}
        onDelete={setDeleting}
        onShare={cloudOn ? (p) => void share(p) : undefined}
      />
      <div className="preset-actions">
        <BigButton variant="light" onClick={() => onEdit(null)}>
          {t('New')}
        </BigButton>
        {cloudOn && (
          <BigButton variant="glass" onClick={() => setLoadOpen(true)}>
            {t('Load a code')}
          </BigButton>
        )}
      </div>

      <Sheet
        open={!!renaming}
        onClose={() => setRenaming(null)}
        title={t('Rename')}
        closeLabel={t('Cancel')}
        action={
          <BigButton
            disabled={!name.trim()}
            onClick={() => {
              if (renaming) renamePreset(renaming.id, name);
              setRenaming(null);
              refresh((n) => n + 1);
            }}
          >
            {t('Save')}
          </BigButton>
        }
      >
        <input enterKeyHint="done" className="friends-input preset-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label={t('Name')} />
      </Sheet>

      <Sheet
        open={loadOpen}
        onClose={() => {
          wanted.current++;
          setBusy(false);
          setLoadOpen(false);
        }}
        title={t('Load a code')}
        closeLabel={t('Cancel')}
        action={
          <BigButton disabled={busy || code.trim().length < 6} onClick={() => void load()}>
            {busy ? t('Loading…') : t('Load')}
          </BigButton>
        }
      >
        <input enterKeyHint="done" className="friends-input preset-input" value={code} onChange={(e) => setCode(e.target.value)} placeholder={t('6-letter code')} maxLength={9} autoCapitalize="characters" aria-label={t('6-letter code')} />
      </Sheet>

      <Sheet open={!!message} onClose={() => setMessage(null)} title={message?.title ?? ''} closeLabel={t('Done')}>
        <p className="lead">{message?.text}</p>
        {message?.code && <p className="preset-code">{groupCode(message.code)}</p>}
        {message?.report && (
          <button
            type="button"
            className="text-btn bad"
            disabled={busy}
            onClick={() => {
              const { code: reported, id } = message.report!;
              setBusy(true);
              void reportPreset(reported, id)
                .then(({ ok, title, text }) => {
                  refresh((n) => n + 1);
                  // A failed report keeps its button, so it can be tried again.
                  setMessage(ok ? { title, text } : { title, text, report: { code: reported, id } });
                })
                .finally(() => setBusy(false));
            }}
          >
            {busy ? t('Reporting…') : t('Report as inappropriate')}
          </button>
        )}
      </Sheet>

      {deleting && (
        <Alert
          title={t('Delete “{name}”?', { name: shown(deleting.name) })}
          text={t('It’s gone from this phone.')}
          action={t('Delete')}
          onConfirm={() => {
            deletePreset(deleting.id);
            setDeleting(null);
            refresh((n) => n + 1);
          }}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
