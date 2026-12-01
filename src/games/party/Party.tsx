import { useMemo, useState } from 'react';
import { load, save } from '../../lib/storage';
import type { GameProps } from '../types';
import { unlocked, type FeatureId } from '../../premium/catalog';
import { allowedPawn, cleanSettings, type PartySettings } from './premium';
import { openPaywall } from '../../premium/paywallStore';
import { useEntitlements } from '../../premium/store';
import { allBoards, BOARDS, deleteBoard, finishDraft, freeToPlay, markLegacy, mayOpenDraft, deleteDraft, drafts as savedDrafts, saveBoard, saveDraft, type Board, type Draft } from './boards';
import Editor from './Editor';
import { pawnById, PAWNS, type PawnDef } from './pawns';
import Play from './Play';
import Setup from './Setup';
import { useCrewButton } from '../../lib/turn';

/** Pawns as they may be played: a Premium one without Premium becomes the next free classic one. */
function freePawns(pawns: Record<string, PawnDef>, ok: (p: PawnDef) => boolean): Record<string, PawnDef> {
  const used = new Set(Object.values(pawns).filter(ok).map((p) => p.id));
  return Object.fromEntries(
    Object.entries(pawns).map(([id, p]) => {
      if (ok(p)) return [id, p];
      const swap = PAWNS.find((q) => ok(q) && !used.has(q.id)) ?? PAWNS[0];
      used.add(swap.id);
      return [id, swap];
    }),
  );
}

/** Everyone's pawn: the one they had last time, else the next free classic one. */
function pawnsFor(ids: string[]): Record<string, PawnDef> {
  const saved = load<Record<string, string>>('party-pawns', {});
  const out: Record<string, PawnDef> = {};
  const used = new Set<string>();
  for (const id of ids) {
    const want = saved[id];
    if (want && PAWNS.some((p) => p.id === want) && !used.has(want)) {
      out[id] = pawnById(want);
      used.add(want);
    }
  }
  for (const id of ids) {
    if (out[id]) continue;
    const free = PAWNS.find((p) => !used.has(p.id)) ?? PAWNS[0];
    out[id] = free;
    used.add(free.id);
  }
  return out;
}

/** Party: a board game. Pick a board and pawns, roll, move, and do what the field says. */
export default function Party({ players, exit }: GameProps) {
  const [boards, setBoards] = useState(() => {
    // Boards saved before they were Premium stay free: noted once, before anything new is saved.
    markLegacy();
    return allBoards();
  });
  const owned = useEntitlements();
  const mayBoards = unlocked('party.boards', owned);
  const mayShare = unlocked('party.share', owned);
  const mayPacks = unlocked('party.board-packs', owned);
  const may = (id: FeatureId) => unlocked(id, owned);
  const canPlay = (b: Board) => (b.premium ? mayPacks : freeToPlay(b) || mayBoards);
  const [settings, setSettings] = useState(() => load<unknown>('party-settings', null));
  // Settings and pawns as they may be played (checked again at the start).
  const playable = cleanSettings(settings, may);
  const [boardId, setBoardId] = useState(() => load<string>('party-board', 'classic'));
  const [picked, setPawns] = useState(() => pawnsFor(players.map((p) => p.id)));
  // Someone added to the crew mid-way gets the next free pawn (and plays from the next game).
  const pawns = useMemo(() => {
    const missing = players.filter((p) => !picked[p.id]);
    if (!missing.length) return picked;
    const used = new Set(Object.values(picked).map((d) => d.id));
    const out = { ...picked };
    for (const p of missing) {
      const free = PAWNS.find((d) => !used.has(d.id)) ?? PAWNS[0];
      out[p.id] = free;
      used.add(free.id);
    }
    return out;
  }, [players, picked]);
  const [editing, setEditing] = useState<{ board: Board; asNew: boolean; draft?: Draft; legacy?: boolean } | null>(null);
  // Boards saved unfinished, to go on with.
  const [drafts, setDrafts] = useState(savedDrafts);
  const [game, setGame] = useState(0);
  // The board a game is played on, fixed at its start: Premium ending mid-game never swaps it.
  const [playing, setPlaying] = useState<{ board: Board; settings: PartySettings; pawns: Record<string, PawnDef> } | null>(null);
  // A board that's locked now (saved as the last one played, made with Premium that has ended) isn't played: the first one is.
  const found = boards.find((b) => b.id === boardId);
  const board = found && canPlay(found) ? found : boards[0];
  // The crew button on the setup (board and pawns), not in the editor or the game.
  useCrewButton(!editing && !game ? 'crew' : null);

  // The editor stays open once entered (only entering it is Premium): work in it is never lost.
  if (editing) {
    return (
      <Editor
        key={editing.board.id + editing.asNew + (editing.draft?.id ?? '')}
        board={editing.board}
        asNew={editing.asNew}
        draft={editing.draft}
        onCancel={() => setEditing(null)}
        onSave={(b) => {
          // Saving a board to play is Premium (checked again here), except finishing a legacy draft; a draft can always be kept.
          if (!mayBoards && !(editing.draft && mayOpenDraft(editing.draft.id))) return openPaywall('party.boards');
          saveBoard(b);
          // Finished: the draft it was is done with (a legacy one's board is legacy too).
          if (editing.draft) {
            finishDraft(editing.draft.id, b.id);
            deleteDraft(editing.draft.id);
          }
          setDrafts(savedDrafts());
          setBoards(allBoards());
          setBoardId(b.id);
          save('party-board', b.id);
          setEditing(null);
        }}
        onDraft={(d) => {
          // A draft is always kept, Premium or not: no work is lost.
          saveDraft(d);
          setDrafts(savedDrafts());
          setEditing(null);
        }}
        onDelete={
          editing.draft
            ? () => {
                deleteDraft(editing.draft!.id);
                setDrafts(savedDrafts());
                setEditing(null);
              }
            : editing.asNew
              ? undefined
              : () => {
                  deleteBoard(editing.board.id);
                  setBoards(allBoards());
                  setBoardId('classic');
                  setEditing(null);
                }
        }
      />
    );
  }

  // The pawns as they'll be played (a Premium pick without Premium shows as a free one).
  const shownPawns = freePawns(pawns, (p) => allowedPawn(p, may));

  if (game && playing)
    return (
      <Play
        key={game}
        board={playing.board}
        settings={playing.settings}
        players={players}
        pawns={playing.pawns}
        exit={exit}
        onAgain={() => {
          // Play again: checked again, as at a start.
          if (!canPlay(playing.board)) {
            setGame(0);
            setPlaying(null);
            return;
          }
          // Settings and pawns checked again too (Premium may have ended).
          setPlaying({ ...playing, settings: playable, pawns: freePawns(playing.pawns, (p) => allowedPawn(p, may)) });
          setGame(game + 1);
        }}
      />
    );

  return (
    <Setup
      players={players}
      boards={boards}
      boardId={board.id}
      onBoard={(id) => {
        setBoardId(id);
        save('party-board', id);
      }}
      pawns={shownPawns}
      onPawns={(p) => {
        // Only the pawn that was picked changes: saved picks shown as a free pawn (Premium ended) stay saved.
        const changed = Object.fromEntries(Object.entries(p).filter(([k, v]) => shownPawns[k]?.id !== v.id));
        setPawns({ ...picked, ...changed });
        save('party-pawns', { ...load<Record<string, string>>('party-pawns', {}), ...Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.id])) });
      }}
      canPlay={canPlay}
      mayBoards={mayBoards}
      mayShare={mayShare}
      mayOpen={(d) => mayBoards || mayOpenDraft(d.id)}
      mayPawns={may('party.pawns')}
      maySettings={may('party.settings')}
      settings={playable}
      onSettings={(s) => {
        setSettings(s);
        save('party-settings', s);
      }}
      onDeleteBoard={(b) => {
        deleteBoard(b.id);
        setBoards(allBoards());
        if (boardId === b.id) {
          setBoardId('classic');
          save('party-board', 'classic');
        }
      }}
      onDeleteDraft={(d) => {
        deleteDraft(d.id);
        setDrafts(savedDrafts());
      }}
      onEdit={(b, asNew) => (mayBoards ? setEditing({ board: b, asNew }) : openPaywall('party.boards'))}
      drafts={drafts}
      onDraft={(d) => {
        // A draft saved before boards were Premium opens for free (to finish it); any other needs Premium.
        const legacy = !mayBoards && mayOpenDraft(d.id);
        if (!mayBoards && !legacy) return openPaywall('party.boards');
        // Going on with a draft: of the board it changes (if that's still there), else a new one.
        const base = d.base ? boards.find((b) => b.id === d.base) : undefined;
        setEditing({ board: base ?? BOARDS[0], asNew: !base, draft: d, legacy });
      }}
      onShared={(b) => {
        if (!mayShare) return openPaywall('party.share');
        saveBoard(b);
        setBoards(allBoards());
        setBoardId(b.id);
        save('party-board', b.id);
      }}
      onStart={() => {
        setPlaying({ board, settings: playable, pawns: freePawns(pawns, (p) => allowedPawn(p, may)) });
        setGame(1);
      }}
    />
  );
}
