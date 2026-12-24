import { useState } from 'react';
import BigButton from '../../components/BigButton';
import Select from '../../components/Select';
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
 * how a game is won, start positions of your own (saved, shared) and board designs.
 */
export default function RulesSheet({
  open,
  onClose,
  onCancel,
  rules,
  onRules,
  position,
  onPosition,
}: {
  open: boolean;
  /** Save: keep the changes. */
  onClose: () => void;
  /** Cancel: put back the settings as they were when the sheet opened. */
  onCancel: () => void;
  rules: TttRules;
  onRules: (r: TttRules) => void;
  position: { id: string; p: Position } | null;
  onPosition: (p: { id: string; p: Position } | null) => void;
}) {
  const may = useMay();
  const [editing, setEditing] = useState<{ id: string | null; name: string; p: Position } | null>(null);
  const set = (x: Partial<TttRules>) => onRules({ ...rules, ...x });
  return (
    <Sheet open={open} onClose={onCancel} title={t('Board & rules')} closeLabel={t('Cancel')} action={<BigButton onClick={onClose}>{t('Save')}</BigButton>}>
      <section className="section">
        <h3 className="section-title">{t('Modes')}</h3>
        {may('mega-ttt.modes') ? (
          <div className="panel nf-opts">
            <Select
              label={t('Blitz')}
              value={String(rules.blitz)}
              options={[{ id: '0', name: t('Off') }, ...BLITZ.map((n) => ({ id: String(n), name: t('{n} s a move', { n }) }))]}
              onChange={(v) => set({ blitz: Number(v) })}
            />
            <Select
              label={t('Match')}
              value={rules.match}
              options={[
                { id: 'single', name: t('One game') },
                { id: 'best3', name: t('Best of 3') },
                { id: 'best5', name: t('Best of 5') },
              ]}
              onChange={(match) => set({ match })}
            />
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
          <div className="panel nf-opts">
            <Select
              label={t('How a game is won')}
              value={rules.win}
              options={[
                { id: 'line', name: t('Three in a row') },
                { id: 'most', name: t('Most boards') },
                { id: 'line-most', name: t('A row, else most boards') },
              ]}
              onChange={(win) => set({ win })}
            />
          </div>
        ) : (
          <Locked feature="mega-ttt.board" locked className="preset-locked">
            <span className="preset-locked-title">{t('How a game is won')}</span>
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
            <input enterKeyHint="done" className="friends-input preset-input" value={editing.name} maxLength={40} placeholder={t('Name')} aria-label={t('Name')} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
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
