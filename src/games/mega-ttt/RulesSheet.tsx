import { useState } from 'react';
import BigButton from '../../components/BigButton';
import Sheet from '../../components/Sheet';
import { t } from '../../i18n';
import { Locked } from '../../premium/PremiumLock';
import PresetShelf from '../../premium/PresetShelf';
import { savePreset } from '../../premium/presets';
import { LooksButton, useMay } from '../../premium/RulesBits';
import { newGame, type Mark } from './logic';
import { BLITZ, cleanPosition, type Position, type TttRules } from './premium';

const SPEC = { game: 'mega-ttt', kind: 'position', data: cleanPosition };

/**
 * Mega Tic Tac Toe's Premium settings before the first mark: modes (Blitz, best of, Ultimate),
 * how a game is won, a tournament, start positions of your own (saved, shared) and board designs.
 */
export default function RulesSheet({
  open,
  onClose,
  rules,
  onRules,
  position,
  onPosition,
}: {
  open: boolean;
  onClose: () => void;
  rules: TttRules;
  onRules: (r: TttRules) => void;
  position: { id: string; p: Position } | null;
  onPosition: (p: { id: string; p: Position } | null) => void;
}) {
  const may = useMay();
  const [editing, setEditing] = useState<{ id: string | null; name: string; p: Position } | null>(null);
  const set = (x: Partial<TttRules>) => onRules({ ...rules, ...x });
  const pill = <K extends keyof TttRules>(key: K, value: TttRules[K], label: string, disabled = false) => (
    <button key={String(value)} type="button" role="radio" aria-checked={rules[key] === value} disabled={disabled} className={`nf-pill sm${rules[key] === value ? ' on' : ''}`} onClick={() => set({ [key]: value } as Partial<TttRules>)}>
      {label}
    </button>
  );
  return (
    <Sheet open={open} onClose={onClose} tall title={t('Rules & board')} closeLabel={t('Done')}>
      <section className="section">
        <h3 className="section-title">{t('Modes')}</h3>
        {may('mega-ttt.modes') ? (
          <div className="panel nf-opts no-rounds">
            <div className="nf-opt wrap" role="radiogroup" aria-label={t('Blitz')}>
              <span className="nf-opt-label">{t('Blitz')}</span>
              {pill('blitz', 0, t('Off'))}
              {BLITZ.map((n) => pill('blitz', n, t('{n} s a move', { n })))}
            </div>
            <div className="nf-opt wrap" role="radiogroup" aria-label={t('Match')}>
              <span className="nf-opt-label">{t('Match')}</span>
              {pill('match', 'single', t('One game'))}
              {pill('match', 'best3', t('Best of 3'))}
              {pill('match', 'best5', t('Best of 5'))}
            </div>
            <div className="settings-list">
              <button type="button" role="switch" aria-checked={rules.ultimate} className={`setting-row${rules.ultimate ? ' on' : ''}`} onClick={() => set({ ultimate: !rules.ultimate })}>
                <span className="setting-text">
                  <span className="setting-label">{t('Ultimate Challenge')}</span>
                  <span className="setting-hint">{t('A drawn board counts for both players in a line.')}</span>
                </span>
                <span className="switch">
                  <span className="switch-knob" />
                </span>
              </button>
            </div>
          </div>
        ) : (
          <Locked feature="mega-ttt.modes" locked className="preset-locked">
            <span className="preset-locked-title">{t('Blitz, best of 3 or 5, Ultimate Challenge')}</span>
          </Locked>
        )}
      </section>

      <section className="section">
        <h3 className="section-title">{t('Board settings')}</h3>
        {may('mega-ttt.board') ? (
          <div className="nf-opt wrap" role="radiogroup" aria-label={t('How a game is won')}>
            <span className="nf-opt-label">{t('How a game is won')}</span>
            {pill('win', 'line', t('Three in a row'))}
            {pill('win', 'most', t('Most boards'))}
            {pill('win', 'line-most', t('A row, else most boards'))}
          </div>
        ) : (
          <Locked feature="mega-ttt.board" locked className="preset-locked">
            <span className="preset-locked-title">{t('How a game is won')}</span>
          </Locked>
        )}
      </section>

      <section className="section">
        <h3 className="section-title">{t('Tournament')}</h3>
        {may('mega-ttt.tournament') ? (
          <div className="nf-opt wrap" role="radiogroup" aria-label={t('Tournament')}>
            {pill('match', 'single', t('Off'))}
            {pill('match', 'tour3', t('{n} games', { n: 3 }))}
            {pill('match', 'tour5', t('{n} games', { n: 5 }))}
            {pill('match', 'tour7', t('{n} games', { n: 7 }))}
          </div>
        ) : (
          <Locked feature="mega-ttt.tournament" locked className="preset-locked">
            <span className="preset-locked-title">{t('Tournament')}</span>
          </Locked>
        )}
      </section>

      <section className="section">
        <h3 className="section-title">{t('Start positions')}</h3>
        {position && (
          <button type="button" className="text-btn" onClick={() => onPosition(null)}>
            {t('Start from an empty board')}
          </button>
        )}
        <PresetShelf
          feature="mega-ttt.challenges"
          spec={SPEC}
          picked={position?.id}
          title={t('Start positions')}
          onPick={(p) => onPosition({ id: p.id, p: p.data })}
          onEdit={(p) => setEditing(p ? { id: p.id, name: p.name, p: p.data } : { id: null, name: t('Our position'), p: { cells: newGame().cells, turn: 'X' } })}
        />
      </section>
      <LooksButton categories={['ttt']} title={t('Board designs')} />

      {editing && (
        <Sheet
          open
          onClose={() => setEditing(null)}
          title={editing.id ? t('Change the position') : t('New start position')}
          closeLabel={t('Cancel')}
          action={
            <BigButton
              disabled={!editing.name.trim() || !cleanPosition(editing.p)}
              onClick={() => {
                const id = editing.id ?? `pos-${Date.now().toString(36)}`;
                if (savePreset({ v: 1, id, game: 'mega-ttt', kind: 'position', name: editing.name, data: editing.p, updatedAt: Date.now() })) {
                  onPosition({ id, p: editing.p });
                  setEditing(null);
                }
              }}
            >
              {t('Save')}
            </BigButton>
          }
        >
          <div className="nf-editor">
            <input className="friends-input preset-input" value={editing.name} maxLength={40} placeholder={t('Name')} aria-label={t('Name')} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            <p className="nf-opt-note on">{t('Tap a cell: X, then O, then empty again.')}</p>
            <div className="ttt-editor">
              {editing.p.cells.map((board, b) => (
                <div key={b} className="ttt-editor-board">
                  {board.map((c, i) => (
                    <button
                      key={i}
                      type="button"
                      className="ttt-editor-cell"
                      aria-label={c ?? t('Empty')}
                      onClick={() => {
                        const next: Mark | null = c == null ? 'X' : c === 'X' ? 'O' : null;
                        setEditing({ ...editing, p: { ...editing.p, cells: editing.p.cells.map((x, j) => (j === b ? x.map((y, k) => (k === i ? next : y)) : x)) } });
                      }}
                    >
                      {c ?? ''}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <div className="nf-opt" role="radiogroup" aria-label={t('Who moves first')}>
              <span className="nf-opt-label">{t('Who moves first')}</span>
              {(['X', 'O'] as Mark[]).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={editing.p.turn === m} className={`nf-pill${editing.p.turn === m ? ' on' : ''}`} onClick={() => setEditing({ ...editing, p: { ...editing.p, turn: m } })}>
                  {m}
                </button>
              ))}
            </div>
            {!cleanPosition(editing.p) && <p className="nf-opt-note on bad">{t('This position is already decided: leave at least one move to play.')}</p>}
          </div>
        </Sheet>
      )}
    </Sheet>
  );
}
