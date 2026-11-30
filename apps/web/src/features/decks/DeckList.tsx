import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '../../components/Field.tsx';
import { Button, buttonClass } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { ConfirmDialog } from '../../components/Dialog.tsx';
import { useToast } from '../../components/Toast.tsx';
import { countsPerDeck, type DeckCounts } from '../../db/repositories/counts.ts';
import { archiveDeck, deleteDeck, listDecks, restoreDeck } from '../../db/repositories/decks.ts';
import { deleteFolder, folderPaths, listFolders } from '../../db/repositories/folders.ts';
import type { DeckRow, FolderRow } from '../../db/types.ts';
import { useTick } from '../../lib/hooks.ts';
import { pluralise } from '../../lib/format.ts';
import type { Retention } from '../stats/stats.ts';
import { DeckFormDialog, FolderFormDialog } from './DeckDialogs.tsx';

type Dialogs =
  | { kind: 'deck'; deck?: DeckRow; folderId?: string }
  | { kind: 'folder'; folder?: FolderRow }
  | { kind: 'delete-deck'; deck: DeckRow }
  | { kind: 'delete-folder'; folder: FolderRow }
  | null;

export function DeckList({ retention }: { retention?: Map<string, Retention> }) {
  const db = useDb();
  const toast = useToast();
  const tick = useTick(60_000);
  const [showArchived, setShowArchived] = useState(false);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [params, setParams] = useSearchParams();

  // The sidebar's Add buttons arrive as /decks?add=deck: open the new-deck dialog once, then tidy the address.
  useEffect(() => {
    if (params.get('add') !== 'deck') return;
    setDialog({ kind: 'deck' });
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('add');
        return next;
      },
      { replace: true },
    );
  }, [params, setParams]);

  const decks = useLiveQuery(() => listDecks(db), [db]);
  const archived = useLiveQuery(() => listDecks(db, { archived: true }), [db]);
  const folders = useLiveQuery(() => listFolders(db), [db]);
  const counts = useLiveQuery(() => countsPerDeck(db, Date.now()), [db, tick]);

  if (!decks || !archived || !folders) return <p aria-busy="true">Loading decks…</p>;

  const paths = folderPaths(folders);
  const unfiled = decks.filter((d) => !d.folderId || !paths.has(d.folderId));
  const sortedFolders = [...folders].sort((a, b) =>
    (paths.get(a.id) ?? '').localeCompare(paths.get(b.id) ?? ''),
  );

  const run = async (action: () => Promise<unknown>, message: string) => {
    try {
      await action();
      toast(message, 'success');
    } catch (e) {
      toast(`Something went wrong: ${e instanceof Error ? e.message : String(e)}`, 'error');
    }
  };

  const row = (deck: DeckRow, isArchived: boolean) => (
    <DeckRowItem
      key={deck.id}
      deck={deck}
      counts={counts?.get(deck.id)}
      retention={retention?.get(deck.id)}
      archived={isArchived}
      onEdit={() => setDialog({ kind: 'deck', deck })}
      onArchive={() => void run(() => archiveDeck(db, deck.id), `Archived “${deck.title}”`)}
      onRestore={() => void run(() => restoreDeck(db, deck.id), `Restored “${deck.title}”`)}
      onDelete={() => setDialog({ kind: 'delete-deck', deck })}
    />
  );

  return (
    <section aria-labelledby="decks-heading">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="decks-heading" className="text-xl font-semibold">
          Decks
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={() => setDialog({ kind: 'deck' })}>
            New deck
          </Button>
          <Button onClick={() => setDialog({ kind: 'folder' })}>New folder</Button>
        </div>
      </div>

      {decks.length === 0 && folders.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
          <p className="mb-2">No decks yet.</p>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Create a deck, browse the bundled{' '}
            <Link className="underline" to="/public-decks">
              Public decks
            </Link>
            , or import a bundle or restore a backup in{' '}
            <Link className="underline" to="/settings">
              Settings
            </Link>
            .
          </p>
        </div>
      )}

      {unfiled.length > 0 && (
        <ul className="mb-4 space-y-2">{unfiled.map((d) => row(d, false))}</ul>
      )}

      {sortedFolders.map((folder) => {
        const inFolder = decks.filter((d) => d.folderId === folder.id);
        return (
          <div key={folder.id} className="mb-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="font-medium text-slate-700 dark:text-slate-300">
                <span aria-hidden="true">📁 </span>
                {paths.get(folder.id)}
              </h3>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDialog({ kind: 'deck', folderId: folder.id })}
                >
                  Add deck
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDialog({ kind: 'folder', folder })}
                >
                  Rename
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDialog({ kind: 'delete-folder', folder })}
                >
                  Delete
                </Button>
              </div>
            </div>
            {inFolder.length > 0 ? (
              <ul className="space-y-2">{inFolder.map((d) => row(d, false))}</ul>
            ) : (
              <p className="text-sm text-slate-500">Empty folder.</p>
            )}
          </div>
        );
      })}

      {archived.length > 0 && (
        <div className="mt-6">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-indigo-600"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            Show archived decks ({archived.length})
          </label>
          {showArchived && <ul className="mt-2 space-y-2">{archived.map((d) => row(d, true))}</ul>}
        </div>
      )}

      {dialog?.kind === 'deck' && (
        <DeckFormDialog
          deck={dialog.deck}
          defaultFolderId={dialog.folderId}
          folders={folders}
          onClose={(created) => {
            setDialog(null);
            if (created) toast(`Created “${created.title}”`, 'success');
          }}
        />
      )}
      {dialog?.kind === 'folder' && (
        <FolderFormDialog
          folder={dialog.folder}
          folders={folders}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'delete-deck' && (
        <ConfirmDialog
          title="Delete deck?"
          danger
          confirmLabel="Delete deck"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const { deck } = dialog;
            setDialog(null);
            await run(() => deleteDeck(db, deck.id), `Deleted “${deck.title}”`);
          }}
        >
          <p>
            <strong>{dialog.deck.title}</strong> and its{' '}
            {pluralise(counts?.get(dialog.deck.id)?.total ?? 0, 'card')} will be deleted. Your
            review history stays, so your streak and stats keep those days, and importing a file
            that still has this deck will not bring it back unless you choose to. Archive it instead
            if you might want it back soon.
          </p>
        </ConfirmDialog>
      )}
      {dialog?.kind === 'delete-folder' && (
        <ConfirmDialog
          title="Delete folder?"
          danger
          confirmLabel="Delete folder"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const { folder } = dialog;
            setDialog(null);
            await run(() => deleteFolder(db, folder.id), `Deleted folder “${folder.name}”`);
          }}
        >
          <p>
            The folder <strong>{dialog.folder.name}</strong> will be deleted. Decks inside it are
            kept and move up one level.
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}

interface DeckRowItemProps {
  deck: DeckRow;
  counts: DeckCounts | undefined;
  retention: Retention | undefined;
  archived: boolean;
  onEdit: () => void;
  onArchive: () => void;
  onRestore: () => void;
  onDelete: () => void;
}

function DeckRowItem({
  deck,
  counts,
  retention,
  archived,
  onEdit,
  onArchive,
  onRestore,
  onDelete,
}: DeckRowItemProps) {
  return (
    <li
      data-testid="deck-row"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="min-w-0 flex-1">
        <Link to={`/decks/${deck.id}`} className="font-medium hover:underline">
          {deck.title}
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span>{pluralise(counts?.total ?? 0, 'card')}</span>
          {!archived && counts && counts.due > 0 && (
            <Badge tone="due" title="Cards due for review now">
              {counts.due} due
            </Badge>
          )}
          {!archived && counts && counts.unseen > 0 && (
            <Badge tone="new">{counts.unseen} new</Badge>
          )}
          {retention?.rate != null && (
            <span title="Share of reviews not marked Again, last 90 days">
              {Math.round(retention.rate * 100)}% retention
            </span>
          )}
          {archived && <Badge>Archived</Badge>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {!archived && (
          <Link to={`/study/${deck.id}`} className={buttonClass('primary', 'sm')}>
            Study<span className="sr-only"> {deck.title}</span>
          </Link>
        )}
        <Button size="sm" variant="ghost" onClick={onEdit}>
          Edit<span className="sr-only"> {deck.title}</span>
        </Button>
        {archived ? (
          <Button size="sm" variant="ghost" onClick={onRestore}>
            Restore<span className="sr-only"> {deck.title}</span>
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={onArchive}>
            Archive<span className="sr-only"> {deck.title}</span>
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onDelete}>
          Delete<span className="sr-only"> {deck.title}</span>
        </Button>
      </div>
    </li>
  );
}
