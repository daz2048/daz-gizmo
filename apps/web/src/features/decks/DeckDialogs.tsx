import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { SelectField, TextAreaField, TextField } from '../../components/Field.tsx';
import { createDeck, setDeckFolder, updateDeck } from '../../db/repositories/decks.ts';
import { createFolder, folderPaths, renameFolder } from '../../db/repositories/folders.ts';
import type { DeckRow, FolderRow } from '../../db/types.ts';

export function DeckFormDialog({
  deck,
  folders,
  defaultFolderId,
  onClose,
}: {
  deck?: DeckRow;
  folders: FolderRow[];
  defaultFolderId?: string;
  onClose: (created?: DeckRow) => void;
}) {
  const { t } = useTranslation('decks');
  const db = useDb();
  const [title, setTitle] = useState(deck?.title ?? '');
  const [description, setDescription] = useState(deck?.description ?? '');
  const [folderId, setFolderId] = useState(deck?.folderId ?? defaultFolderId ?? '');
  const [busy, setBusy] = useState(false);
  const paths = folderPaths(folders);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      if (deck) {
        await updateDeck(db, deck.id, { title, description });
        await setDeckFolder(db, deck.id, folderId || undefined);
        onClose();
      } else {
        onClose(await createDeck(db, { title, description, ...(folderId ? { folderId } : {}) }));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={deck ? t('dialog.deck.titleEdit') : t('dialog.deck.titleNew')}
      onClose={() => onClose()}
    >
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <TextField
          label={t('dialog.deck.title')}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          data-autofocus
        />
        <TextAreaField
          label={t('dialog.deck.description')}
          value={description}
          rows={2}
          onChange={(e) => setDescription(e.target.value)}
        />
        <SelectField
          label={t('dialog.deck.folder')}
          value={folderId}
          onChange={(e) => setFolderId(e.target.value)}
        >
          <option value="">{t('dialog.deck.noFolder')}</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {paths.get(f.id) ?? f.name}
            </option>
          ))}
        </SelectField>
        <div className="flex justify-end gap-2 pt-2">
          <Button onClick={() => onClose()}>{t('dialog.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={!title.trim() || busy}>
            {deck ? t('dialog.deck.save') : t('dialog.deck.create')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function FolderFormDialog({
  folder,
  folders,
  onClose,
}: {
  folder?: FolderRow;
  folders: FolderRow[];
  onClose: () => void;
}) {
  const { t } = useTranslation('decks');
  const db = useDb();
  const [name, setName] = useState(folder?.name ?? '');
  const [parentId, setParentId] = useState('');
  const paths = folderPaths(folders);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (folder) await renameFolder(db, folder.id, name);
    else await createFolder(db, { name, ...(parentId ? { parentId } : {}) });
    onClose();
  };

  return (
    <Dialog
      title={folder ? t('dialog.folder.titleRename') : t('dialog.folder.titleNew')}
      onClose={onClose}
    >
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <TextField
          label={t('dialog.folder.name')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          data-autofocus
        />
        {!folder && folders.length > 0 && (
          <SelectField
            label={t('dialog.folder.inside')}
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
          >
            <option value="">{t('dialog.folder.topLevel')}</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {paths.get(f.id) ?? f.name}
              </option>
            ))}
          </SelectField>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button onClick={onClose}>{t('dialog.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={!name.trim()}>
            {folder ? t('dialog.folder.rename') : t('dialog.folder.create')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
