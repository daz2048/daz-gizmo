import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { CheckboxField, SelectField, TextField } from '../../components/Field.tsx';
import { useToast } from '../../components/Toast.tsx';
import { tableCounts, deleteAllData } from '../../db/repositories/counts.ts';
import { listImportRuns } from '../../db/repositories/importRuns.ts';
import {
  getPersistenceStatus,
  requestPersistence,
  storageEstimate,
  type PersistenceStatus,
} from '../../db/persist.ts';
import { canPickDirectory, pickDirectoryFiles } from '../../lib/fileAccess.ts';
import { formatBytes, formatDateTime, pluralise } from '../../lib/format.ts';
import { useLastBackup, useBackupAction } from '../importExport/BackupBanner.tsx';
import { ImportDialog } from '../importExport/ImportDialog.tsx';
import { MascotPicker } from '../mascots/MascotPicker.tsx';
import { ThemePicker } from '../theme/ThemePicker.tsx';
import { importMediaFiles } from '../importExport/mediaFolder.ts';
import {
  loadStudySettings,
  normaliseStudySettings,
  QUESTION_MODES,
  saveStudySettings,
  type StudySettings,
} from './studySettings.ts';
import type { QuestionMode } from '@julia-studyfox/core';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
    >
      <h2 id={id} className="mb-3 text-lg font-semibold">
        {title}
      </h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function SettingsPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <AppearanceSection />
      <StorageSection />
      <BackupSection />
      <ImportSection />
      <StudySection />
      <DataSection />
      <DangerSection />
    </div>
  );
}

function AppearanceSection() {
  return (
    <Section id="appearance-heading" title="Appearance">
      <ThemePicker />
      <p className="text-sm text-slate-600 dark:text-slate-400">
        Light is the default. “Match my device” follows your system setting and changes with it.
      </p>
      <MascotPicker />
    </Section>
  );
}

const PERSIST_TEXT: Record<PersistenceStatus, string> = {
  granted: 'Persistent: the browser will not clear this data when space runs low.',
  'not-granted':
    'Not persistent: the browser may clear this data under storage pressure. Back up regularly, and use “Request persistent storage”.',
  unsupported: 'This browser does not support persistent storage. Back up regularly.',
};

function StorageSection() {
  const toast = useToast();
  const [status, setStatus] = useState<PersistenceStatus | null>(null);
  const [estimate, setEstimate] = useState<{ usage: number; quota: number } | null>(null);

  useEffect(() => {
    void getPersistenceStatus().then(setStatus);
    void storageEstimate().then(setEstimate);
  }, []);

  return (
    <Section id="storage-heading" title="Storage">
      <p data-testid="persistence-status" className="text-sm">
        {status === null ? 'Checking…' : PERSIST_TEXT[status]}
      </p>
      {estimate && (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Using {formatBytes(estimate.usage)} of roughly {formatBytes(estimate.quota)} available.
        </p>
      )}
      {status !== 'granted' && status !== 'unsupported' && (
        <Button
          onClick={() =>
            void requestPersistence().then((next) => {
              setStatus(next);
              toast(
                next === 'granted'
                  ? 'Storage is now persistent'
                  : 'The browser did not grant persistent storage',
                next === 'granted' ? 'success' : 'info',
              );
            })
          }
        >
          Request persistent storage
        </Button>
      )}
    </Section>
  );
}

function FileButton({
  label,
  accept,
  multiple,
  testId,
  onFiles,
  variant,
}: {
  label: string;
  accept?: string;
  multiple?: boolean;
  testId: string;
  onFiles: (files: File[]) => void;
  variant?: 'primary' | 'secondary';
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant={variant} onClick={() => input.current?.click()}>
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        data-testid={testId}
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length > 0) onFiles(files);
        }}
      />
    </>
  );
}

function BackupSection() {
  const last = useLastBackup();
  const { run, busy } = useBackupAction();
  const [includeMedia, setIncludeMedia] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);

  return (
    <Section id="backup-heading" title="Backup and restore">
      <p className="text-sm" data-testid="last-backup">
        {last ? `Last backup: ${formatDateTime(last)}` : 'You have not made a backup yet.'}
      </p>
      <CheckboxField
        label="Include images in the backup file"
        hint="Makes the file larger. Without it the file is text-only and images stay in this browser (or in your media folder)."
        checked={includeMedia}
        onChange={(e) => setIncludeMedia(e.target.checked)}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={busy} onClick={() => void run(includeMedia)}>
          {busy ? 'Backing up…' : 'Export backup'}
        </Button>
        <FileButton
          label="Restore from backup…"
          accept=".json,application/json"
          testId="restore-input"
          onFiles={(files) => setRestoreFile(files[0] ?? null)}
        />
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Backups are JSON files you can keep in git or cloud storage. Restoring replaces all current
        data.
      </p>
      {restoreFile && (
        <ImportDialog file={restoreFile} purpose="restore" onClose={() => setRestoreFile(null)} />
      )}
    </Section>
  );
}

function ImportSection() {
  const db = useDb();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const missing = useLiveQuery(() => db.media.filter((m) => !m.blob).count(), [db]);

  const loadMedia = async (files: File[]) => {
    try {
      const result = await importMediaFiles(db, files, (done, total) =>
        setProgress(`Checking images… ${done}/${total}`),
      );
      const bits = [`${result.loaded} loaded`, `${result.alreadyHad} already stored`];
      if (result.mismatched.length)
        bits.push(`${result.mismatched.length} skipped (contents do not match the file name)`);
      if (result.ignored.length)
        bits.push(`${result.ignored.length} ignored (not named <sha256>.<ext>)`);
      toast(`Media folder: ${bits.join(', ')}`, result.mismatched.length ? 'error' : 'success');
    } catch (e) {
      toast(`Could not load images: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      setProgress(null);
    }
  };

  const pickFolder = async () => {
    try {
      const files = await pickDirectoryFiles();
      if (files) await loadMedia(files);
    } catch (e) {
      toast(`Could not read the folder: ${e instanceof Error ? e.message : String(e)}`, 'error');
    }
  };

  return (
    <Section id="import-heading" title="Import">
      <p className="text-sm text-slate-600 dark:text-slate-400">
        Import a bundle exported from Gizmo. Importing the same file again never creates duplicates.
      </p>
      <div className="flex flex-wrap gap-2">
        <FileButton
          label="Import bundle…"
          variant="primary"
          accept=".json,application/json"
          testId="import-input"
          onFiles={(f) => setFile(f[0] ?? null)}
        />
        {canPickDirectory() ? (
          <Button onClick={() => void pickFolder()}>Load media folder…</Button>
        ) : (
          <FileButton
            label="Load media files…"
            multiple
            accept="image/*"
            testId="media-input"
            onFiles={(f) => void loadMedia(f)}
          />
        )}
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Images are matched by their <code>&lt;sha256&gt;.&lt;ext&gt;</code> file names, e.g. from{' '}
        <code>data/media</code>.
      </p>
      {progress && (
        <p role="status" className="text-sm">
          {progress}
        </p>
      )}
      {missing !== undefined && missing > 0 && (
        <p className="text-sm text-amber-700 dark:text-amber-300" data-testid="media-missing">
          {pluralise(missing, 'image')} referenced by your cards {missing === 1 ? 'has' : 'have'} no
          stored bytes yet.
        </p>
      )}
      {file && <ImportDialog file={file} purpose="import" onClose={() => setFile(null)} />}
    </Section>
  );
}

function StudySection() {
  const db = useDb();
  const toast = useToast();
  // Number inputs are edited as text so that "0." can be typed on the way to "0.95".
  const [draft, setDraft] = useState<{
    newPerDay: string;
    questionMode: QuestionMode;
    desiredRetention: string;
  } | null>(null);

  // Serialised so the form is only reset when a stored value really changes (for example after a
  // restore), not whenever another settings row such as the last backup time is written.
  const stored = useLiveQuery(async () => JSON.stringify(await loadStudySettings(db)), [db]);
  useEffect(() => {
    if (stored === undefined) return;
    const s = JSON.parse(stored) as StudySettings;
    setDraft({
      newPerDay: String(s.newPerDay),
      questionMode: s.questionMode,
      desiredRetention: String(s.desiredRetention),
    });
  }, [stored]);
  if (!draft) return null;

  return (
    <Section id="study-heading" title="Study">
      <form
        className="grid gap-3 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          void saveStudySettings(db, normaliseStudySettings(draft)).then((saved) => {
            setDraft({
              newPerDay: String(saved.newPerDay),
              questionMode: saved.questionMode,
              desiredRetention: String(saved.desiredRetention),
            });
            toast('Study settings saved', 'success');
          });
        }}
      >
        <TextField
          label="New cards per day"
          type="number"
          min={0}
          max={1000}
          value={draft.newPerDay}
          onChange={(e) => setDraft({ ...draft, newPerDay: e.target.value })}
        />
        <SelectField
          label="Question style"
          hint="True/false, multi-select, order and match cards are asked as themselves in every style except flashcards only."
          value={draft.questionMode}
          onChange={(e) => setDraft({ ...draft, questionMode: e.target.value as QuestionMode })}
        >
          {QUESTION_MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Desired retention"
          type="number"
          min={0.7}
          max={0.99}
          step={0.01}
          hint="0.90 means aim to remember 90% of cards when they come due."
          value={draft.desiredRetention}
          onChange={(e) => setDraft({ ...draft, desiredRetention: e.target.value })}
        />
        <div className="sm:col-span-3">
          <Button type="submit" variant="primary">
            Save study settings
          </Button>
        </div>
      </form>
    </Section>
  );
}

function DataSection() {
  const db = useDb();
  const counts = useLiveQuery(() => tableCounts(db), [db]);
  const runs = useLiveQuery(async () => (await listImportRuns(db)).slice(0, 5), [db]);
  const items: { key: keyof NonNullable<typeof counts>; label: string }[] = [
    { key: 'folders', label: 'Folders' },
    { key: 'decks', label: 'Decks' },
    { key: 'cards', label: 'Cards' },
    { key: 'schedule', label: 'Schedules' },
    { key: 'reviewLogs', label: 'Reviews' },
    { key: 'media', label: 'Images' },
    { key: 'deletions', label: 'Deleted' },
  ];
  return (
    <Section id="data-heading" title="Your data">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-7" data-testid="data-summary">
        {items.map(({ key, label }) => (
          <div key={key}>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="text-xl font-semibold" data-testid={`count-${key}`}>
              {counts ? counts[key] : '…'}
            </dd>
          </div>
        ))}
      </dl>
      {runs && runs.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer">Recent imports</summary>
          <ul className="mt-1 space-y-1">
            {runs.map((r) => (
              <li key={r.id}>
                {formatDateTime(r.startedAt)} · {r.source} · {r.mode}: {r.counts.cards.added} new,{' '}
                {r.counts.cards.updated} updated, {r.counts.cards.skipped} unchanged cards
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

function DangerSection() {
  const db = useDb();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');

  const wipe = async () => {
    await deleteAllData(db);
    setOpen(false);
    setTyped('');
    toast('All data deleted', 'success');
  };

  return (
    <section
      aria-labelledby="danger-heading"
      className="rounded-lg border border-red-300 bg-white p-4 dark:border-red-900 dark:bg-slate-900"
    >
      <h2 id="danger-heading" className="mb-2 text-lg font-semibold text-red-700 dark:text-red-400">
        Danger zone
      </h2>
      <p className="mb-3 text-sm">
        Permanently deletes every deck, card, schedule, review and stored image in this browser.
      </p>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Delete all data…
      </Button>
      {open && (
        <Dialog
          title="Delete all data?"
          onClose={() => setOpen(false)}
          footer={
            <>
              <Button onClick={() => setOpen(false)}>Cancel</Button>
              <Button variant="danger" disabled={typed !== 'DELETE'} onClick={() => void wipe()}>
                Delete everything
              </Button>
            </>
          }
        >
          <p className="text-sm">
            This cannot be undone. Make sure you have a backup you can restore from, then type{' '}
            <strong>DELETE</strong> to confirm.
          </p>
          <TextField
            label="Type DELETE to confirm"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            data-autofocus
            autoComplete="off"
          />
        </Dialog>
      )}
    </section>
  );
}
