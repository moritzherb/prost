import { useState, type CSSProperties } from 'react';
import Alert from '../../components/Alert';
import Avatar from '../../components/Avatar';
import BigButton from '../../components/BigButton';
import Sheet from '../../components/Sheet';
import { t } from '../../i18n';
import { buzz, sfx } from '../../lib/fx';
import { cloudOn } from '../../net/cloud';
import type { Player } from '../../state/AppState';
import Collection, { LooksRow } from '../../premium/Collection';
import { Locked } from '../../premium/PremiumLock';
import type { PartySettings } from './premium';
import { PawnIcon } from './bits';
import { FetchBoardSheet, ShareBoardSheet } from './BoardCode';
import type { Board, Draft } from './boards';
import { loadFigures, PAWNS, type PawnDef } from './pawns';
import Glyph from '../../components/Glyph';
import { PlusIcon } from '../../components/Icons';
import type { GlyphName } from '../../lib/glyphs';

// The 3D figures start loading as soon as the setup is opened, before the picker needs them.
loadFigures();

const THEME_ICON: Record<string, GlyphName> = { classic: 'dice' };

interface Props {
  players: Player[];
  boards: Board[];
  boardId: string;
  onBoard: (id: string) => void;
  pawns: Record<string, PawnDef>;
  onPawns: (p: Record<string, PawnDef>) => void;
  /** Whether this board may be played now (the game's own and legacy ones always; your own with Premium). */
  canPlay: (b: Board) => boolean;
  mayBoards: boolean;
  mayShare: boolean;
  /** A draft that may be opened now: any with Premium, else one saved before boards were Premium. */
  mayOpen: (d: Draft) => boolean;
  /** Premium pawns and settings may be picked. */
  mayPawns: boolean;
  maySettings: boolean;
  settings: PartySettings;
  onSettings: (s: PartySettings) => void;
  /** Deleting your own boards and drafts: always free. */
  onDeleteBoard: (b: Board) => void;
  onDeleteDraft: (d: Draft) => void;
  onEdit: (b: Board, asNew: boolean) => void;
  /** Boards saved unfinished: tapping one goes on with it in the editor. */
  drafts: Draft[];
  onDraft: (d: Draft) => void;
  /** A board someone shared, loaded by its code: save it and pick it. */
  onShared: (b: Board) => void;
  onStart: () => void;
}

/** Before the game: which board, and everyone's pawn. */
/** How long the + card shows its ring before the board editor opens. */
export const MAKE_FLASH_MS = 120;

export default function Setup({ players, boards, boardId, onBoard, pawns, onPawns, canPlay, mayBoards, mayShare, mayOpen, mayPawns, maySettings, settings, onSettings, onDeleteBoard, onDeleteDraft, onEdit, drafts, onDraft, onShared, onStart }: Props) {
  // The ⋯ menu of a board or draft of your own, and the delete it asks about.
  const [menu, setMenu] = useState<{ board?: Board; draft?: Draft } | null>(null);
  // The "+" card rings green a moment before the editor opens, like a board being picked.
  const [making, setMaking] = useState(false);
  const [looks, setLooks] = useState(false);
  const [deleting, setDeleting] = useState<{ board?: Board; draft?: Draft } | null>(null);
  const [picking, setPicking] = useState<Player | null>(null);
  // The pawn marked in the picker: only taken once it is confirmed.
  const [chosen, setChosen] = useState<PawnDef | null>(null);
  const [sharing, setSharing] = useState<Board | null>(null);
  const [fetching, setFetching] = useState(false);
  const board = boards.find((b) => b.id === boardId) ?? boards[0];
  // The game's own boards (and the packs), then the ones made on this phone or loaded by a code.
  const builtIn = boards.filter((b) => !b.custom);
  const own = boards.filter((b) => b.custom);

  const pick = (p: Player, def: PawnDef) => {
    // One pawn each: the picker doesn't offer one that someone else has.
    if (players.some((q) => q.id !== p.id && pawns[q.id]?.id === def.id)) return;
    onPawns({ ...pawns, [p.id]: def });
    setPicking(null);
  };

  return (
    <div className="bd pt-setup">
      <section className="section no-fold">
        <h3 className="section-title">{t('Boards')}</h3>
        <div className="pt-boards">
          {builtIn.map((b) => (
            <div key={b.id} className="pt-board-wrap">
            {!canPlay(b) ? (
              <Locked key={b.id} feature={b.premium ? 'party.board-packs' : 'party.boards'} locked className="pt-board-card" label={b.custom ? b.name : t(b.name)}>
                <span className="pt-board-emoji" aria-hidden>
                  <Glyph name={b.premium ? (b.icon ?? 'dice') : 'pencil'} />
                </span>
                <span className="pt-board-name">{b.custom ? b.name : t(b.name)}</span>
                <span className="pt-board-sub">{b.premium ? t('Board pack, {n} fields', { n: b.fields.length - 1 }) : t('Your own, {n} fields', { n: b.fields.length - 1 })}</span>
              </Locked>
            ) : (
            <button
              key={b.id}
              type="button"
              className={`pt-board-card${b.id === board.id ? ' on' : ''}`}
              aria-pressed={b.id === board.id}
              onClick={() => {
                sfx.tick();
                buzz(10);
                onBoard(b.id);
              }}
            >
              <span className="pt-board-emoji" aria-hidden>
                <Glyph name={b.icon ?? THEME_ICON[b.theme] ?? 'dice'} />
              </span>
              <span className="pt-board-name">{b.custom ? b.name : t(b.name)}</span>
              <span className="pt-board-sub">{b.custom ? t('Your own, {n} fields', { n: b.fields.length - 1 }) : t('{n} fields', { n: b.fields.length - 1 })}</span>
            </button>
            )}
            {b.custom && <MoreButton name={b.name} onClick={() => setMenu({ board: b })} />}
            </div>
          ))}
        </div>
      </section>

      <section className="section no-fold">
        <h3 className="section-title">{t('Custom boards')}</h3>
        <div className="pt-boards">
          {own.map((b) => (
            <div key={b.id} className="pt-board-wrap">
            {!canPlay(b) ? (
              <Locked key={b.id} feature={b.premium ? 'party.board-packs' : 'party.boards'} locked className="pt-board-card" label={b.custom ? b.name : t(b.name)}>
                <span className="pt-board-emoji" aria-hidden>
                  <Glyph name={b.premium ? (b.icon ?? 'dice') : 'pencil'} />
                </span>
                <span className="pt-board-name">{b.custom ? b.name : t(b.name)}</span>
                <span className="pt-board-sub">{b.premium ? t('Board pack, {n} fields', { n: b.fields.length - 1 }) : t('Your own, {n} fields', { n: b.fields.length - 1 })}</span>
              </Locked>
            ) : (
            <button
              key={b.id}
              type="button"
              className={`pt-board-card${b.id === board.id ? ' on' : ''}`}
              aria-pressed={b.id === board.id}
              onClick={() => {
                sfx.tick();
                buzz(10);
                onBoard(b.id);
              }}
            >
              <span className="pt-board-emoji" aria-hidden>
                <Glyph name={b.icon ?? THEME_ICON[b.theme] ?? 'dice'} />
              </span>
              <span className="pt-board-name">{b.custom ? b.name : t(b.name)}</span>
              <span className="pt-board-sub">{b.custom ? t('Your own, {n} fields', { n: b.fields.length - 1 }) : t('{n} fields', { n: b.fields.length - 1 })}</span>
            </button>
            )}
            {b.custom && <MoreButton name={b.name} onClick={() => setMenu({ board: b })} />}
            </div>
          ))}
          {drafts.map((d) => (
            <div key={d.id} className="pt-board-wrap">
            {!mayOpen(d) ? (
              <Locked key={d.id} feature="party.boards" locked className="pt-board-card draft" label={d.name}>
                <span className="pt-board-emoji" aria-hidden>
                  <Glyph name="pencil" />
                </span>
                <span className="pt-board-name">{d.name}</span>
                <span className="pt-board-sub">{t('Draft, {n} fields', { n: Math.max(0, d.spots.length - 1) })}</span>
              </Locked>
            ) : (
            <button
              key={d.id}
              type="button"
              className="pt-board-card draft"
              onClick={() => {
                sfx.tick();
                onDraft(d);
              }}
            >
              <span className="pt-board-emoji" aria-hidden>
                <Glyph name="pencil" />
              </span>
              <span className="pt-board-name">{d.name}</span>
              <span className="pt-board-sub">{t('Draft, {n} fields', { n: Math.max(0, d.spots.length - 1) })}</span>
            </button>
            )}
            <MoreButton name={d.name} onClick={() => setMenu({ draft: d })} />
            </div>
          ))}
          {mayBoards ? (
            <button
              type="button"
              className={`pt-board-card pt-board-new${making ? ' on' : ''}`}
              aria-pressed={making}
              onClick={() => {
                if (making) return;
                sfx.tick();
                buzz(10);
                setMaking(true);
                // The ring is feedback for the tap, not a wait: the editor follows right after.
                window.setTimeout(() => {
                  setMaking(false);
                  onEdit(board, true);
                }, MAKE_FLASH_MS);
              }}
            >
              <span className="pt-board-plus" aria-hidden>
                <PlusIcon />
              </span>
              <span className="pt-board-sub">{own.length + drafts.length ? t('Make another board') : t('Make your own board')}</span>
            </button>
          ) : (
            <Locked feature="party.boards" locked className="pt-board-card pt-board-new" label={t('Make your own board')}>
              <span className="pt-board-plus" aria-hidden>
                <PlusIcon />
              </span>
              <span className="pt-board-sub">{t('Make your own board')}</span>
            </Locked>
          )}
        </div>
        {cloudOn && (
          <div className="pt-board-tools">
            {mayShare ? (
              <>
                <button type="button" className="text-btn pt-link" disabled={!board.custom} onClick={() => setSharing(board)}>
                  {t('Share board')}
                </button>
                <button type="button" className="text-btn pt-link" onClick={() => setFetching(true)}>
                  {t('Load board')}
                </button>
              </>
            ) : (
              <>
                <Locked feature="party.share" locked className="text-btn pt-link" label={t('Share board')}>
                  {t('Share board')}
                </Locked>
                <Locked feature="party.share" locked className="text-btn pt-link" label={t('Load board')}>
                  {t('Load board')}
                </Locked>
              </>
            )}
          </div>
        )}
        {cloudOn && mayShare && !board.custom && <p className="fine-print center">{t('Pick one of your boards to share it.')}</p>}
        {cloudOn && (
          <>
            <ShareBoardSheet board={sharing} onClose={() => setSharing(null)} />
            <FetchBoardSheet
              open={fetching}
              onClose={() => setFetching(false)}
              onBoard={(b) => {
                setFetching(false);
                onShared(b);
              }}
            />
          </>
        )}
      </section>

      <Sheet open={!!menu} onClose={() => setMenu(null)} title={menu?.board?.name ?? menu?.draft?.name ?? ''} closeLabel={t('Cancel')}>
        <div className="stack">
          {menu?.board &&
            (mayBoards ? (
              <BigButton
                variant="glass"
                onClick={() => {
                  onEdit(menu.board!, false);
                  setMenu(null);
                }}
              >
                {t('Edit this board')}
              </BigButton>
            ) : (
              <Locked feature="party.boards" locked className="big-btn big-btn-lg big-btn-glass" label={t('Edit this board')}>
                {t('Edit this board')}
              </Locked>
            ))}
          {menu?.board && cloudOn && mayShare && (
            <BigButton
              variant="glass"
              onClick={() => {
                setSharing(menu.board!);
                setMenu(null);
              }}
            >
              {t('Share this board')}
            </BigButton>
          )}
          <BigButton
            variant="glass"
            onClick={() => {
              setDeleting(menu);
              setMenu(null);
            }}
          >
            {menu?.draft ? t('Delete this draft') : t('Delete this board')}
          </BigButton>
        </div>
      </Sheet>
      {deleting && (
        <Alert
          title={t('Delete “{name}”?', { name: deleting.board?.name ?? deleting.draft?.name ?? '' })}
          text={t('It’s gone from this phone.')}
          action={t('Delete')}
          onConfirm={() => {
            if (deleting.board) onDeleteBoard(deleting.board);
            if (deleting.draft) onDeleteDraft(deleting.draft);
            setDeleting(null);
          }}
          onCancel={() => setDeleting(null)}
        />
      )}

      <LooksRow categories={['party-world', 'dice']} title={t('World & dice')} onClick={() => setLooks(true)} />
      <Collection open={looks} onClose={() => setLooks(false)} categories={['party-world', 'dice']} title={t('World & dice')} />

      <section className="section">
        <h3 className="section-title">{t('Game settings')}</h3>
        {maySettings ? (
          <div className="panel nf-opts">
            <SettingPills label={t('Game')} options={['full', 'short'] as const} value={settings.length} names={{ full: t('Full board'), short: t('Short: start a third in') }} onPick={(length) => onSettings({ ...settings, length })} />
            <SettingPills label={t('Dice')} options={['one', 'two', 'small'] as const} value={settings.dice} names={{ one: t('One die'), two: t('Two dice'), small: t('Small die 1–3') }} onPick={(dice) => onSettings({ ...settings, dice })} />
            <SettingPills label={t('Finish')} options={['exact', 'pass'] as const} value={settings.finish} names={{ exact: t('Land on it exactly'), pass: t('Reach it') }} onPick={(finish) => onSettings({ ...settings, finish })} />
            <SettingPills label={t('A 6')} options={[false, true] as const} value={settings.sixAgain} names={{ false: t('Nothing extra'), true: t('Roll again') }} onPick={(sixAgain) => onSettings({ ...settings, sixAgain })} />
          </div>
        ) : (
          <Locked feature="party.settings" locked className="preset-locked">
            <span className="preset-locked-title">{t('Game length, dice, finish and more')}</span>
          </Locked>
        )}
      </section>

      <section className="section no-fold">
        <h3 className="section-title">{t('Pawns')}</h3>
        <div className="pt-pawn-rows">
          {players.map((p) => (
            <button key={p.id} type="button" className="pt-pawn-row" aria-label={`${p.name}: ${t(pawns[p.id].name)}`} onClick={() => {
                setPicking(p);
                setChosen(pawns[p.id]);
              }}
            >
              <span className="bd-avatar sm" style={{ background: p.color }}>
                <Avatar name={p.name} color={p.color} photo={p.photo} />
              </span>
              <span className="pt-pawn-row-name">{p.name}</span>
              {/* Their pawn alone, all in one column on the right (its colour's name only in the picker). */}
              <span className="pt-pawn-row-pawn" aria-hidden>
                <PawnIcon pawn={pawns[p.id]} size={40} />
              </span>
            </button>
          ))}
        </div>
      </section>

      <div className="sticky-action">
        <BigButton size="xl" onClick={onStart}>
          {t('Let’s go')}
        </BigButton>
      </div>

      <Sheet open={!!picking} onClose={() => setPicking(null)} title={picking ? t('{name}’s pawn', { name: picking.name }) : ''}
        closeLabel={t('Cancel')}
        action={
          <BigButton disabled={!picking || !chosen || chosen.id === pawns[picking.id]?.id} onClick={() => picking && chosen && pick(picking, chosen)}>
            {t('Choose')}
          </BigButton>
        }
      >
        <div className="pt-pawn-grid">
          {PAWNS.map((def) => {
            const owner = players.find((q) => pawns[q.id]?.id === def.id);
            // The figures, Gold and Disco are the Premium collection: on show, locked.
            if (def.look !== 'classic' && !mayPawns)
              return (
                <Locked key={def.id} feature="party.pawns" locked className="pt-pawn-choice" label={t(def.name)}>
                  <PawnIcon pawn={def} size={56} />
                  <span className="pt-pawn-choice-name">{t(def.name)}</span>
                </Locked>
              );
            return (
              <button
                key={def.id}
                type="button"
                className={`pt-pawn-choice${chosen?.id === def.id ? ' on' : ''}`}
                aria-pressed={chosen?.id === def.id}
                style={owner ? ({ '--chip': owner.color } as CSSProperties) : undefined}
                disabled={!!owner && owner.id !== picking?.id}
                onClick={() => setChosen(def)}
              >
                <PawnIcon pawn={def} size={56} />
                <span className="pt-pawn-choice-name">{t(def.name)}</span>
                {owner && owner.id !== picking?.id && <span className="pt-pawn-owner">{owner.name}</span>}
              </button>
            );
          })}
        </div>
      </Sheet>
    </div>
  );
}

/** The ⋯ on a board or draft of your own: its actions (deleting is always there, Premium or not). */
function MoreButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button type="button" className="pt-board-more" aria-label={t('More for {name}', { name })} onClick={onClick}>
      <Glyph name="more" />
    </button>
  );
}

/** One game setting: its name, then its choices as pills. */
function SettingPills<T extends string | boolean>({ label, options, value, names, onPick }: { label: string; options: readonly T[]; value: T; names: Record<string, string>; onPick: (v: T) => void }) {
  return (
    <div className="nf-opt pt-setting" role="radiogroup" aria-label={label}>
      <span className="nf-opt-label">{label}</span>
      {options.map((o) => (
        <button key={String(o)} type="button" role="radio" aria-checked={value === o} className={`nf-pill${value === o ? ' on' : ''}`} onClick={() => onPick(o)}>
          {names[String(o)]}
        </button>
      ))}
    </div>
  );
}
