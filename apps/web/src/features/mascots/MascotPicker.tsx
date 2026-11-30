import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { TextField } from '../../components/Field.tsx';
import { useToast } from '../../components/Toast.tsx';
import type { MascotRow } from '../../db/types.ts';
import { formatBytes } from '../../lib/format.ts';
import { BUILTIN_MASCOTS } from './builtin.ts';
import { MascotView, useMascotChoice } from './Mascot.tsx';
import {
  addMascot,
  deleteMascot,
  listMascots,
  renameMascot,
  setMascotChoice,
  uploadChoice,
} from './store.ts';
import { MASCOT_LIMITS, prepareMascotUpload } from './upload.ts';

const ACCEPT =
  'image/png,image/gif,image/webp,image/jpeg,image/svg+xml,.png,.apng,.gif,.webp,.jpg,.jpeg,.svg';

const tileClass = (selected: boolean) =>
  `flex w-28 cursor-pointer flex-col items-center gap-1 rounded-lg border p-2 text-center text-xs font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-indigo-500 ${
    selected
      ? 'border-indigo-500 bg-indigo-50 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-100'
      : 'border-slate-300 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800'
  }`;

/** Settings control: pick the home-page mascot, or upload your own. */
export function MascotPicker() {
  const db = useDb();
  const toast = useToast();
  const choice = useMascotChoice();
  const uploads = useLiveQuery(() => listMascots(db), [db]) ?? [];
  const picker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState<MascotRow | null>(null);
  const [deleting, setDeleting] = useState<MascotRow | null>(null);

  const choose = (next: string) => void setMascotChoice(db, next);

  const upload = async (file: File) => {
    setError(null);
    setBusy(true);
    try {
      const prepared = await prepareMascotUpload(file);
      if (!prepared.ok) {
        setError(prepared.error);
        return;
      }
      const result = await addMascot(db, prepared.mascot, file.name.replace(/\.[^.]+$/, ''));
      if (result.status === 'full') {
        setError(
          `You can keep up to ${MASCOT_LIMITS.maxUploads} uploaded mascots. Delete one first.`,
        );
        return;
      }
      await setMascotChoice(db, uploadChoice(result.mascot.id));
      toast(
        result.status === 'exists'
          ? `“${result.mascot.name}” is already uploaded; it is now your mascot.`
          : prepared.mascot.shrunk
            ? `Mascot added and resized to ${prepared.mascot.width}×${prepared.mascot.height}.`
            : 'Mascot added.',
        'success',
      );
    } catch {
      setError('The mascot could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium">Mascot</legend>
      <div className="flex flex-wrap gap-2" data-testid="mascot-picker">
        {BUILTIN_MASCOTS.map((m) => (
          <Tile key={m.id} id={m.id} name={m.name} selected={choice === m.id} onChoose={choose} />
        ))}
        {uploads.map((m) => (
          <div key={m.id} className="flex flex-col items-center gap-1">
            <Tile
              id={uploadChoice(m.id)}
              name={m.name}
              selected={choice === uploadChoice(m.id)}
              onChoose={choose}
            />
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => setRenaming(m)}>
                Rename<span className="sr-only"> {m.name}</span>
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setDeleting(m)}>
                Delete<span className="sr-only"> {m.name}</span>
              </Button>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => picker.current?.click()} disabled={busy}>
          {busy ? 'Adding…' : 'Upload your own'}
        </Button>
        <input
          ref={picker}
          type="file"
          hidden
          accept={ACCEPT}
          data-testid="mascot-upload-input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void upload(file);
          }}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <p className="text-sm text-slate-600 dark:text-slate-400">
        PNG, GIF, WebP, JPEG or SVG, at least {MASCOT_LIMITS.minSide}×{MASCOT_LIMITS.minSide}. Big
        still images are resized to fit; animated ones must be under{' '}
        {formatBytes(MASCOT_LIMITS.storedBytes)} and {MASCOT_LIMITS.maxSide}×{MASCOT_LIMITS.maxSide}
        . Uploads stay in this browser and are included in your backups.
      </p>
      {renaming && (
        <RenameDialog
          mascot={renaming}
          onClose={() => setRenaming(null)}
          onSave={async (name) => {
            await renameMascot(db, renaming.id, name);
            setRenaming(null);
          }}
        />
      )}
      {deleting && (
        <Dialog
          title={`Delete “${deleting.name}”?`}
          onClose={() => setDeleting(null)}
          footer={
            <>
              <Button onClick={() => setDeleting(null)}>Cancel</Button>
              <Button
                variant="danger"
                onClick={() =>
                  void deleteMascot(db, deleting.id).then(() => {
                    setDeleting(null);
                    toast('Mascot deleted.', 'success');
                  })
                }
              >
                Delete
              </Button>
            </>
          }
        >
          <p className="text-sm">
            The image is removed from this browser. If it is your mascot, Studyfox takes its place.
          </p>
        </Dialog>
      )}
    </fieldset>
  );
}

function Tile({
  id,
  name,
  selected,
  onChoose,
}: {
  id: string;
  name: string;
  selected: boolean;
  onChoose: (id: string) => void;
}) {
  return (
    <label className={tileClass(selected)}>
      <input
        type="radio"
        name="mascot"
        className="sr-only"
        value={id}
        checked={selected}
        onChange={() => onChoose(id)}
      />
      <span className="pointer-events-none block size-16" aria-hidden="true">
        <MascotView choice={id} size={64} float={false} />
      </span>
      <span className="line-clamp-2 break-words">{name}</span>
    </label>
  );
}

function RenameDialog({
  mascot,
  onClose,
  onSave,
}: {
  mascot: MascotRow;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(mascot.name);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void onSave(name);
  };
  return (
    <Dialog title="Rename mascot" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <TextField
          label="Name"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          data-autofocus
        />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary">
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
