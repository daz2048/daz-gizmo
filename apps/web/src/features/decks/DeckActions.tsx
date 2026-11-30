import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { ConfirmDialog } from '../../components/Dialog.tsx';
import { useToast } from '../../components/Toast.tsx';
import { archiveDeck, deleteDeck, restoreDeck } from '../../db/repositories/decks.ts';
import { deleteFolder, listFolders } from '../../db/repositories/folders.ts';
import type { DeckRow, FolderRow } from '../../db/types.ts';
import { DeckFormDialog, FolderFormDialog } from './DeckDialogs.tsx';

/** Runs a change and reports it in a toast; resolves to whether it worked. */
function useRun() {
  const { t } = useTranslation('decks');
  const toast = useToast();
  return async (action: () => Promise<unknown>, message: string): Promise<boolean> => {
    try {
      await action();
      toast(message, 'success');
      return true;
    } catch (e) {
      toast(
        t('list.toast.error', { message: e instanceof Error ? e.message : String(e) }),
        'error',
      );
      return false;
    }
  };
}

/**
 * Change, archive (or restore) and delete one deck. The My decks list only shows top-level decks, so these live on the deck's
 * own page, like the deck menu in Gizmo, and on the archived rows. Renders buttons for the caller's flex container.
 */
export function DeckActions({
  deck,
  cardCount,
  onDeleted,
}: {
  deck: DeckRow;
  cardCount: number;
  /** Called once the deck is gone, so a page showing it can move away. */
  onDeleted?: () => void;
}) {
  const { t } = useTranslation('decks');
  const db = useDb();
  const run = useRun();
  const folders = useLiveQuery(() => listFolders(db), [db]);
  const [dialog, setDialog] = useState<'edit' | 'delete' | null>(null);
  const name = <span className="sr-only"> {deck.title}</span>;

  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setDialog('edit')}>
        {t('row.edit')}
        {name}
      </Button>
      {deck.archivedAt !== undefined ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            void run(
              () => restoreDeck(db, deck.id),
              t('list.toast.restored', { title: deck.title }),
            )
          }
        >
          {t('row.restore')}
          {name}
        </Button>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            void run(
              () => archiveDeck(db, deck.id),
              t('list.toast.archived', { title: deck.title }),
            )
          }
        >
          {t('row.archive')}
          {name}
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={() => setDialog('delete')}>
        {t('row.delete')}
        {name}
      </Button>

      {dialog === 'edit' && folders && (
        <DeckFormDialog deck={deck} folders={folders} onClose={() => setDialog(null)} />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title={t('list.deleteDeck.title')}
          danger
          confirmLabel={t('list.deleteDeck.confirm')}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            setDialog(null);
            const deleted = await run(
              () => deleteDeck(db, deck.id),
              t('list.toast.deleted', { title: deck.title }),
            );
            if (deleted) onDeleted?.();
          }}
        >
          <p>
            <Trans
              t={t}
              i18nKey="list.deleteDeck.body"
              count={cardCount}
              components={{ name: <strong>{deck.title}</strong> }}
            />
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}

/** Add a deck inside, rename and delete one folder: what the My decks list used to show next to every folder. */
export function FolderActions({
  folder,
  onDeleted,
}: {
  folder: FolderRow;
  /** Called once the folder is gone, so a page showing it can move away. */
  onDeleted?: () => void;
}) {
  const { t } = useTranslation('decks');
  const db = useDb();
  const toast = useToast();
  const run = useRun();
  const folders = useLiveQuery(() => listFolders(db), [db]);
  const [dialog, setDialog] = useState<'add' | 'rename' | 'delete' | null>(null);
  const name = <span className="sr-only"> {folder.name}</span>;

  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setDialog('add')}>
        {t('list.addDeck')}
        {name}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setDialog('rename')}>
        {t('list.renameFolder')}
        {name}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setDialog('delete')}>
        {t('list.deleteFolder')}
        {name}
      </Button>

      {dialog === 'add' && folders && (
        <DeckFormDialog
          folders={folders}
          defaultFolderId={folder.id}
          onClose={(created) => {
            setDialog(null);
            if (created) toast(t('list.toast.created', { title: created.title }), 'success');
          }}
        />
      )}
      {dialog === 'rename' && folders && (
        <FolderFormDialog folder={folder} folders={folders} onClose={() => setDialog(null)} />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title={t('list.deleteFolderDialog.title')}
          danger
          confirmLabel={t('list.deleteFolderDialog.confirm')}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            setDialog(null);
            const deleted = await run(
              () => deleteFolder(db, folder.id),
              t('list.toast.folderDeleted', { name: folder.name }),
            );
            if (deleted) onDeleted?.();
          }}
        >
          <p>
            <Trans
              t={t}
              i18nKey="list.deleteFolderDialog.body"
              components={{ name: <strong>{folder.name}</strong> }}
            />
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
