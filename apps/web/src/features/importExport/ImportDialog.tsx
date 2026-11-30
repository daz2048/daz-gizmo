import { useEffect, useState } from 'react';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { CheckboxField } from '../../components/Field.tsx';
import { useToast } from '../../components/Toast.tsx';
import type { ImportCounts } from '../../db/types.ts';
import { pluralise } from '../../lib/format.ts';
import {
  hasStudySettings,
  importBundle,
  previewImport,
  readBundleFile,
  validateBundle,
  type ImportMode,
  type ImportPreview,
  type NotRestored,
  type PreparedBundle,
} from './importBundle.ts';

export type ImportPurpose = 'import' | 'restore';

type ImportSource =
  | { file: File; bundle?: never; sourceName?: never }
  | { file?: never; bundle: unknown; sourceName: string };

const describeDeleted = ({ decks, cards }: NotRestored) =>
  [decks ? pluralise(decks, 'deck') : '', cards ? pluralise(cards, 'card') : '']
    .filter(Boolean)
    .join(' and ');

const ROWS: { key: keyof ImportCounts; label: string }[] = [
  { key: 'folders', label: 'Folders' },
  { key: 'decks', label: 'Decks' },
  { key: 'cards', label: 'Cards' },
  { key: 'schedule', label: 'Schedules' },
  { key: 'reviewLogs', label: 'Review history' },
  { key: 'media', label: 'Images' },
];

export function CountsTable({ counts }: { counts: ImportCounts }) {
  return (
    <table className="w-full text-sm" data-testid="import-counts">
      <thead>
        <tr className="text-left text-xs text-slate-500">
          <th className="py-1 font-medium">Item</th>
          <th className="py-1 text-right font-medium">New</th>
          <th className="py-1 text-right font-medium">Updated</th>
          <th className="py-1 text-right font-medium">Unchanged</th>
        </tr>
      </thead>
      <tbody>
        {ROWS.map(({ key, label }) => (
          <tr key={key} className="border-t border-slate-200 dark:border-slate-800">
            <th scope="row" className="py-1 text-left font-normal">
              {label}
            </th>
            <td className="py-1 text-right">{counts[key].added}</td>
            <td className="py-1 text-right">{counts[key].updated}</td>
            <td className="py-1 text-right">{counts[key].skipped}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Validates a chosen file, previews what would change, and runs the import or restore on confirmation. */
export function ImportDialog({
  purpose,
  onClose,
  catalog = false,
  ...source
}: {
  purpose: ImportPurpose;
  onClose: () => void;
  catalog?: boolean;
} & ImportSource) {
  const db = useDb();
  const toast = useToast();
  const [prepared, setPrepared] = useState<PreparedBundle | null>(null);
  const [mode, setMode] = useState<ImportMode>(purpose === 'restore' ? 'replace' : 'merge');
  const [overwrite, setOverwrite] = useState(false);
  const [restoreDeleted, setRestoreDeleted] = useState(false);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  // What the file holds that was deleted here, as counted while those items are being left out.
  const [deletedInFile, setDeletedInFile] = useState<NotRestored>({ decks: 0, cards: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (source.bundle !== undefined) {
      setPrepared(validateBundle(source.bundle));
      return () => {
        cancelled = true;
      };
    }
    const file = source.file;
    if (!file) {
      setPrepared({ ok: false, errors: ['No bundle or file was selected.'] });
      return;
    }
    void readBundleFile(file).then((result) => !cancelled && setPrepared(result));
    return () => {
      cancelled = true;
    };
  }, [source.bundle, source.file]);

  useEffect(() => {
    if (!prepared?.ok) return;
    let cancelled = false;
    void previewImport(db, prepared.bundle, { mode, overwrite, restoreDeleted }).then((p) => {
      if (cancelled) return;
      setPreview(p);
      if (!restoreDeleted) setDeletedInFile(p.notRestored);
    });
    return () => {
      cancelled = true;
    };
  }, [db, prepared, mode, overwrite, restoreDeleted]);

  const run = async () => {
    if (!prepared?.ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await importBundle(db, prepared.bundle, {
        mode,
        overwrite,
        restoreDeleted: mode === 'merge' && restoreDeleted,
        bundleHash: prepared.bundleHash,
      });
      const c = result.counts;
      const extra = result.warnings.length ? ` (${result.warnings.length} warnings)` : '';
      const settings = result.settingsRestored ? ' and your study settings' : '';
      const leftOut = result.notRestored.cards + result.notRestored.decks;
      const deleted = leftOut ? `; ${leftOut} deleted items left out` : '';
      toast(
        mode === 'replace'
          ? `Restored ${c.decks.added} decks and ${c.cards.added} cards${settings}${extra}`
          : `Imported: ${c.cards.added} new, ${c.cards.updated} updated, ${c.cards.skipped} unchanged cards${deleted}${extra}`,
        'success',
      );
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const title =
    purpose === 'restore'
      ? 'Restore from backup'
      : catalog
        ? 'Import public deck'
        : 'Import bundle';
  const ok = prepared?.ok === true;
  const sourceName = source.sourceName ?? source.file?.name ?? 'Selected bundle';

  return (
    <Dialog
      wide
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} data-autofocus>
            Cancel
          </Button>
          <Button
            variant={mode === 'replace' ? 'danger' : 'primary'}
            disabled={!ok || busy || preview === null}
            onClick={() => void run()}
          >
            {busy ? 'Working…' : mode === 'replace' ? 'Replace all data' : 'Import'}
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {catalog ? 'Bundle' : 'File'}: <strong>{sourceName}</strong>
      </p>
      {prepared === null && <p aria-busy="true">Checking file…</p>}
      {prepared && !prepared.ok && (
        <div
          role="alert"
          className="rounded-md bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100"
        >
          <p className="font-medium">This file cannot be imported. Nothing was changed.</p>
          <ul className="mt-1 list-disc pl-5">
            {prepared.errors.slice(0, 8).map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
          {prepared.errors.length > 8 && (
            <p className="mt-1">…and {prepared.errors.length - 8} more.</p>
          )}
        </div>
      )}
      {prepared?.ok && (
        <>
          {purpose === 'import' ? (
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">How to import</legend>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="mode"
                  className="mt-0.5 accent-indigo-600"
                  checked={mode === 'merge'}
                  onChange={() => setMode('merge')}
                />
                <span>
                  Merge (recommended)
                  <span className="block text-xs text-slate-500">
                    Adds what is new; anything already here (matched by its Gizmo id) is left alone,
                    so importing the same file twice changes nothing.
                  </span>
                </span>
              </label>
              {mode === 'merge' && (
                <div className="pl-6">
                  <CheckboxField
                    label="Overwrite matching decks and cards with the file’s version"
                    hint="Replaces local edits and schedules for those items."
                    checked={overwrite}
                    onChange={(e) => setOverwrite(e.target.checked)}
                  />
                </div>
              )}
              {!catalog && (
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name="mode"
                    className="mt-0.5 accent-indigo-600"
                    checked={mode === 'replace'}
                    onChange={() => setMode('replace')}
                  />
                  <span>
                    Replace everything
                    <span className="block text-xs text-slate-500">
                      Wipes all decks, cards and history here, then loads the file.
                    </span>
                  </span>
                </label>
              )}
            </fieldset>
          ) : (
            <p
              role="alert"
              className="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100"
            >
              Restoring <strong>replaces everything currently stored</strong> (decks, cards,
              schedules, history) with the contents of this backup. Images the backup lists keep
              their stored bytes.
            </p>
          )}
          {preview ? (
            <CountsTable counts={preview.counts} />
          ) : (
            <p aria-busy="true">Working out changes…</p>
          )}
          {mode === 'merge' && deletedInFile.decks + deletedInFile.cards > 0 && (
            <div className="space-y-2 text-sm" data-testid="deleted-in-file">
              <p>
                This file has {describeDeleted(deletedInFile)} that you deleted here.{' '}
                {restoreDeleted ? 'They will be brought back.' : 'They stay deleted.'}
              </p>
              <CheckboxField
                label="Bring back what I deleted"
                hint="Their past reviews still count in your stats. Their schedule comes from the file, so cards without one start as new."
                checked={restoreDeleted}
                onChange={(e) => setRestoreDeleted(e.target.checked)}
              />
            </div>
          )}
          {mode === 'replace' && hasStudySettings(prepared.bundle) && (
            <p className="text-sm" data-testid="restores-settings">
              The study settings saved in this file are restored too.
            </p>
          )}
          {prepared.warnings.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer">{prepared.warnings.length} warnings</summary>
              <ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-5">
                {prepared.warnings.slice(0, 50).map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          Import failed and nothing was changed: {error}
        </p>
      )}
    </Dialog>
  );
}
