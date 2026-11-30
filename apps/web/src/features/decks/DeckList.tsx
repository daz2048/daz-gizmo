import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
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
import type { Retention } from '../stats/stats.ts';
import { DeckFormDialog, FolderFormDialog } from './DeckDialogs.tsx';
import { StudyDeckButton } from './DeckNavigation.tsx';
import { buildDeckTree, countsUnder, studyPath, type FolderNode, type TreeNode } from './tree.ts';

type Dialogs =
  | { kind: 'deck'; deck?: DeckRow; folderId?: string }
  | { kind: 'folder'; folder?: FolderRow }
  | { kind: 'delete-deck'; deck: DeckRow }
  | { kind: 'delete-folder'; folder: FolderRow }
  | null;

export function DeckList({ retention }: { retention?: Map<string, Retention> }) {
  const { t } = useTranslation('decks');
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

  if (!decks || !archived || !folders) return <p aria-busy="true">{t('list.loading')}</p>;

  const paths = folderPaths(folders);
  const tree = buildDeckTree(folders, decks);
  const unfiled = tree.roots.flatMap((node) => (node.kind === 'deck' ? [node.deck] : []));
  // Depth first, each level in Gizmo's order, so a folder is followed by its own subfolders.
  const sortedFolders: FolderNode[] = [];
  const walk = (nodes: readonly TreeNode[]) => {
    for (const node of nodes) {
      if (node.kind !== 'folder') continue;
      sortedFolders.push(node);
      walk(node.children);
    }
  };
  walk(tree.roots);

  const run = async (action: () => Promise<unknown>, message: string) => {
    try {
      await action();
      toast(message, 'success');
    } catch (e) {
      toast(
        t('list.toast.error', { message: e instanceof Error ? e.message : String(e) }),
        'error',
      );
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
      onArchive={() =>
        void run(() => archiveDeck(db, deck.id), t('list.toast.archived', { title: deck.title }))
      }
      onRestore={() =>
        void run(() => restoreDeck(db, deck.id), t('list.toast.restored', { title: deck.title }))
      }
      onDelete={() => setDialog({ kind: 'delete-deck', deck })}
    />
  );

  return (
    <section aria-labelledby="decks-heading">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="decks-heading" className="text-xl font-semibold">
          {t('list.heading')}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={() => setDialog({ kind: 'deck' })}>
            {t('list.newDeck')}
          </Button>
          <Button onClick={() => setDialog({ kind: 'folder' })}>{t('list.newFolder')}</Button>
        </div>
      </div>

      {decks.length === 0 && folders.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
          <p className="mb-2">{t('list.empty.title')}</p>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            <Trans
              t={t}
              i18nKey="list.empty.body"
              components={{
                publicDecks: <Link className="underline" to="/public-decks" />,
                settings: <Link className="underline" to="/settings" />,
              }}
            />
          </p>
        </div>
      )}

      {unfiled.length > 0 && (
        <ul className="mb-4 space-y-2">{unfiled.map((d) => row(d, false))}</ul>
      )}

      {sortedFolders.map((node) => {
        const { folder } = node;
        const inFolder = [
          ...(node.ownDeck ? [node.ownDeck] : []),
          ...node.children.flatMap((child) => (child.kind === 'deck' ? [child.deck] : [])),
        ];
        return (
          <div key={folder.id} className="mb-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="font-medium text-slate-700 dark:text-slate-300">
                <span aria-hidden="true">📁 </span>
                <Link
                  to={`/folders/${folder.id}`}
                  className="inline-flex items-center hover:underline pointer-coarse:min-h-11"
                >
                  {paths.get(folder.id)}
                </Link>
              </h3>
              <div className="flex gap-1">
                <StudyDeckButton
                  size="sm"
                  to={studyPath(node)}
                  cards={countsUnder(node, counts).total}
                  title={folder.name}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDialog({ kind: 'deck', folderId: folder.id })}
                >
                  {t('list.addDeck')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDialog({ kind: 'folder', folder })}
                >
                  {t('list.renameFolder')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDialog({ kind: 'delete-folder', folder })}
                >
                  {t('list.deleteFolder')}
                </Button>
              </div>
            </div>
            {inFolder.length > 0 ? (
              <ul className="space-y-2">{inFolder.map((d) => row(d, false))}</ul>
            ) : node.children.length === 0 ? (
              <p className="text-sm text-slate-500">{t('list.emptyFolder')}</p>
            ) : null}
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
            {t('list.showArchived', { total: archived.length })}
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
            if (created) toast(t('list.toast.created', { title: created.title }), 'success');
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
          title={t('list.deleteDeck.title')}
          danger
          confirmLabel={t('list.deleteDeck.confirm')}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const { deck } = dialog;
            setDialog(null);
            await run(
              () => deleteDeck(db, deck.id),
              t('list.toast.deleted', { title: deck.title }),
            );
          }}
        >
          <p>
            <Trans
              t={t}
              i18nKey="list.deleteDeck.body"
              count={counts?.get(dialog.deck.id)?.total ?? 0}
              components={{ name: <strong>{dialog.deck.title}</strong> }}
            />
          </p>
        </ConfirmDialog>
      )}
      {dialog?.kind === 'delete-folder' && (
        <ConfirmDialog
          title={t('list.deleteFolderDialog.title')}
          danger
          confirmLabel={t('list.deleteFolderDialog.confirm')}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const { folder } = dialog;
            setDialog(null);
            await run(
              () => deleteFolder(db, folder.id),
              t('list.toast.folderDeleted', { name: folder.name }),
            );
          }}
        >
          <p>
            <Trans
              t={t}
              i18nKey="list.deleteFolderDialog.body"
              components={{ name: <strong>{dialog.folder.name}</strong> }}
            />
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
  const { t } = useTranslation('decks');
  return (
    <li
      data-testid="deck-row"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="min-w-0 flex-1">
        <Link
          to={`/decks/${deck.id}`}
          className="inline-flex items-center font-medium hover:underline pointer-coarse:min-h-11"
        >
          {deck.title}
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span>{t('cardCount', { count: counts?.total ?? 0 })}</span>
          {!archived && counts && counts.due > 0 && (
            <Badge tone="due" title={t('row.dueTitle')}>
              {t('badge.due', { count: counts.due })}
            </Badge>
          )}
          {!archived && counts && counts.unseen > 0 && (
            <Badge tone="new">{t('badge.new', { count: counts.unseen })}</Badge>
          )}
          {retention?.rate != null && (
            <span title={t('row.retentionTitle')}>
              {t('row.retention', { percent: Math.round(retention.rate * 100) })}
            </span>
          )}
          {archived && <Badge>{t('row.archived')}</Badge>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {!archived && (
          <Link to={`/study/${deck.id}`} className={buttonClass('primary', 'sm')}>
            {t('row.study')}
            <span className="sr-only"> {deck.title}</span>
          </Link>
        )}
        <Button size="sm" variant="ghost" onClick={onEdit}>
          {t('row.edit')}
          <span className="sr-only"> {deck.title}</span>
        </Button>
        {archived ? (
          <Button size="sm" variant="ghost" onClick={onRestore}>
            {t('row.restore')}
            <span className="sr-only"> {deck.title}</span>
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={onArchive}>
            {t('row.archive')}
            <span className="sr-only"> {deck.title}</span>
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onDelete}>
          {t('row.delete')}
          <span className="sr-only"> {deck.title}</span>
        </Button>
      </div>
    </li>
  );
}
