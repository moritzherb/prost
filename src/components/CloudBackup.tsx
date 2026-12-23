import { useMemo, useRef, useState } from 'react';
import { RowIcon, type RowGlyph } from './Icons';
import { getLang, t } from '../i18n';
import { backUp, deleteMyData, groupCode, restore } from '../net/cloud';
import { refreshAccount, useAccount } from '../net/account';
import { forgetSynced } from '../net/accountSync';
import { backupMade, setSyncOn, useSync } from '../net/backupSync';
import { forgetJoined } from '../net/social';
import { forgetProgress } from '../progress/season';
import { Switch } from '../hub/HubPage';
import BigButton from './BigButton';
import { CodeCard, CodeForm, CodePending, cloudMessage, useCloud } from './CloudBits';
import Sheet from './Sheet';

type Open = 'backup' | 'restore' | 'delete' | null;

/** Settings → "New phone?": everything under a code, and back onto another phone with it. */
export default function CloudBackup() {
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  return (
    <section className="section">
      <h2 className="section-title">{t('New phone?')}</h2>
      <p className="fine-print">{t('Back up your players, boards, settings and stats under a code. On the new phone, bring them in with that code.')}</p>
      <div className="settings-list">
        <Row icon="backup" label={t('Make a backup code')} hint={t('A new code each time, the old one stops working')} onClick={() => setOpen('backup')} />
        <SyncRow />
        <Row icon="restore" label={t('Bring in a backup')} hint={t('Replaces what’s on this phone')} onClick={() => setOpen('restore')} />
        <Row icon="trash" label={t('Delete my data on the server')} hint={t('Balance, XP, achievements, backup, shares')} onClick={() => setOpen('delete')} />
      </div>
      <BackupSheet open={open === 'backup'} onClose={close} />
      <RestoreSheet open={open === 'restore'} onClose={close} />
      <DeleteSheet open={open === 'delete'} onClose={close} />
    </section>
  );
}

/** Cloud Sync: the backup kept up to date under the same code; for an account, synced key by key (net/accountSync.ts). */
function SyncRow() {
  const sync = useSync();
  const account = useAccount();
  if (account.permanent)
    return (
      <Switch
        label={t('Sync with my account')}
        hint={sync.on && sync.at ? t('Last synced {when}. Your other phones get changes the next time they start.', { when: new Date(sync.at).toLocaleString(getLang(), { dateStyle: 'medium', timeStyle: 'short' }) }) : t('Players, boards, settings and stats on every phone you sign in on')}
        on={sync.on && !sync.lost}
        onToggle={() => setSyncOn(!(sync.on && !sync.lost))}
      />
    );
  const hint = sync.lost
    ? t('This phone has no backup on the server. Make a backup code first.')
    : sync.on && sync.at
      ? t('Same code. Last updated {when}.', { when: new Date(sync.at).toLocaleString(getLang(), { dateStyle: 'medium', timeStyle: 'short' }) })
      : t('Same code, updated when you leave the app');
  return <Switch label={t('Keep my backup up to date')} hint={hint} on={sync.on && !sync.lost} onToggle={() => setSyncOn(!(sync.on && !sync.lost))} />;
}

function Row({ icon, label, hint, onClick }: { icon: RowGlyph; label: string; hint: string; onClick: () => void }) {
  return (
    <button type="button" className="setting-row" onClick={onClick}>
      <span className="setting-emoji" aria-hidden="true">
        <RowIcon name={icon} />
      </span>
      <span className="setting-text">
        <span className="setting-label">{label}</span>
        <span className="setting-hint">{hint}</span>
      </span>
    </button>
  );
}

function BackupSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const run = useMemo(() => (open ? () => backUp().then((code) => (backupMade(), code)) : null), [open]);
  const { busy, value, error, retry } = useCloud(run);
  return (
    <Sheet open={open} onClose={onClose} title={t('Backup code')} closeLabel={t('Done')}>
      {!error && <p className="lead">{t('Write it down or send it to yourself. Whoever has it can bring your data onto their phone.')}</p>}
      <CodePending busy={busy} error={error} sample="XXXX-XXXX-XXXX" onRetry={retry} />
      {value && <CodeCard code={groupCode(value)} text={t('My prost backup code: {code}', { code: groupCode(value) })} />}
    </Sheet>
  );
}

function RestoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const asked = useRef(0);
  const close = () => {
    asked.current++;
    setBusy(false);
    setError('');
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title={t('Bring in a backup')} closeLabel={t('Cancel')}>
      <p className="lead">{t('Type the 12-letter backup code. Everything on this phone is replaced by the backup.')}</p>
      <CodeForm
        length={12}
        label={t('Backup code')}
        busy={busy}
        onSubmit={(code) => {
          const mine = ++asked.current;
          setBusy(true);
          setError('');
          restore(code, () => mine === asked.current).catch((e) => {
            if (mine !== asked.current) return;
            setError(cloudMessage(e));
            setBusy(false);
          });
        }}
      />
      {error && <p className="fine-print cloud-error">{error}</p>}
    </Sheet>
  );
}

function DeleteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [state, setState] = useState<'ask' | 'busy' | 'done' | string>('ask');
  return (
    <Sheet
      open={open}
      onClose={() => {
        setState('ask');
        onClose();
      }}
      title={t('Delete my data on the server')}
      closeLabel={state === 'done' ? t('Done') : t('Cancel')}
    >
      {state === 'done' ? (
        <p className="lead">{t('Deleted. What’s on this phone stays.')}</p>
      ) : (
        <>
          <p className="lead">{t('Your balance and what you bought with it, XP, achievements, game history, backup and everything you shared are deleted from the server for good. What’s on this phone stays.')}</p>
          {state !== 'ask' && state !== 'busy' && <p className="fine-print cloud-error">{state}</p>}
          <BigButton
            variant="danger"
            busy={state === 'busy'}
            onClick={() => {
              setState('busy');
              deleteMyData().then(
                () => {
                  // What came from the server is gone there: not owned or joined here either.
                  setSyncOn(false);
                  forgetJoined();
                  forgetProgress();
                  forgetSynced();
                  // The username went too: "Delete account" asks for the e-mail now.
                  void refreshAccount().catch(() => undefined);
                  setState('done');
                },
                (e) => setState(cloudMessage(e)),
              );
            }}
          >
            {t('Delete')}
          </BigButton>
        </>
      )}
    </Sheet>
  );
}
