import { useState, type FormEvent } from 'react';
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
    <Dialog title={deck ? 'Edit deck' : 'New deck'} onClose={() => onClose()}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <TextField
          label="Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          data-autofocus
        />
        <TextAreaField
          label="Description (optional)"
          value={description}
          rows={2}
          onChange={(e) => setDescription(e.target.value)}
        />
        <SelectField label="Folder" value={folderId} onChange={(e) => setFolderId(e.target.value)}>
          <option value="">No folder</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {paths.get(f.id) ?? f.name}
            </option>
          ))}
        </SelectField>
        <div className="flex justify-end gap-2 pt-2">
          <Button onClick={() => onClose()}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!title.trim() || busy}>
            {deck ? 'Save' : 'Create deck'}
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
    <Dialog title={folder ? 'Rename folder' : 'New folder'} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <TextField
          label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          data-autofocus
        />
        {!folder && folders.length > 0 && (
          <SelectField
            label="Inside"
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
          >
            <option value="">Top level</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {paths.get(f.id) ?? f.name}
              </option>
            ))}
          </SelectField>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!name.trim()}>
            {folder ? 'Rename' : 'Create folder'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
