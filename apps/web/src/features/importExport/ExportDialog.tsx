import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { SelectField } from '../../components/Field.tsx';
import { useToast } from '../../components/Toast.tsx';
import { saveFile } from '../../lib/fileAccess.ts';
import {
  buildExportFile,
  summariseExport,
  type ExportFormat,
  type ExportScope,
  type ExportSummary,
} from './exportFile.ts';

const FORMATS: ExportFormat[] = ['studyfox', 'apkg', 'anki-text', 'csv'];

const SAVE_TYPES: Record<ExportFormat, { description: string; accept: Record<string, string[]> }> =
  {
    studyfox: {
      description: 'Julia Studyfox deck',
      accept: { 'application/json': ['.json'] },
    },
    apkg: { description: 'Anki deck package', accept: { 'application/octet-stream': ['.apkg'] } },
    'anki-text': { description: 'Anki text', accept: { 'text/plain': ['.txt'] } },
    csv: { description: 'CSV', accept: { 'text/csv': ['.csv'] } },
  };

const scopeKey = (s: ExportScope) => (s.kind === 'all' ? 'all' : `${s.kind}:${s.id}`);
const parseScope = (key: string): ExportScope => {
  const [kind, id] = key.split(':');
  return kind === 'deck' || kind === 'folder' ? { kind, id: id ?? '' } : { kind: 'all' };
};

/**
 * Exports cards for other apps: an Anki package, Anki "Notes in Plain Text" or CSV. Shows what leaves, what is
 * simplified and what is not carried, before anything is written. Schedules and history are never included.
 */
export function ExportDialog({
  scope: fixedScope,
  onClose,
}: {
  /** When set the scope is fixed (a deck or folder page); otherwise the dialog offers a choice. */
  scope?: ExportScope;
  onClose: () => void;
}) {
  const { t } = useTranslation('importExport');
  const db = useDb();
  const toast = useToast();
  const [format, setFormat] = useState<ExportFormat>('studyfox');
  const [chosen, setChosen] = useState<ExportScope>({ kind: 'all' });
  const [summary, setSummary] = useState<ExportSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scope = fixedScope ?? chosen;

  const places = useLiveQuery(async () => {
    const [folders, decks] = await Promise.all([db.folders.toArray(), db.decks.toArray()]);
    const byId = new Map(folders.map((f) => [f.id, f]));
    const trail = (folderId: string | undefined): string[] => {
      const out: string[] = [];
      for (
        let f = folderId ? byId.get(folderId) : undefined;
        f && out.length < 32;
        f = f.parentId ? byId.get(f.parentId) : undefined
      ) {
        out.unshift(f.name);
      }
      return out;
    };
    return [
      ...folders.map((f) => ({
        key: `folder:${f.id}`,
        label: [...trail(f.parentId), f.name].join(' › '),
      })),
      ...decks
        .filter((d) => !d.archivedAt)
        .map((d) => ({ key: `deck:${d.id}`, label: [...trail(d.folderId), d.title].join(' › ') })),
    ].sort((a, b) => a.label.localeCompare(b.label));
  }, [db]);

  const key = useMemo(() => scopeKey(scope), [scope]);
  useEffect(() => {
    let cancelled = false;
    setSummary(null);
    void summariseExport(db, parseScope(key)).then((s) => !cancelled && setSummary(s));
    return () => {
      cancelled = true;
    };
  }, [db, key]);

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const file = await buildExportFile(db, { format, scope });
      const result = await saveFile(file.name, file.blob, SAVE_TYPES[format]);
      if (result === 'cancelled') return;
      toast(
        t('export.done', {
          name: file.name,
          cards: t('counts.card', { count: file.plan.notes.length }),
        }),
        'success',
      );
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const degraded = format === 'studyfox' ? [] : Object.entries(summary?.plan.degraded ?? {});
  const cards = summary?.plan.notes.length ?? 0;

  return (
    <Dialog
      wide
      title={t('export.title')}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t('dialog.cancel')}</Button>
          <Button variant="primary" disabled={busy || cards === 0} onClick={() => void run()}>
            {busy ? t('dialog.working') : t('export.button')}
          </Button>
        </>
      }
    >
      {!fixedScope && (
        <SelectField
          label={t('export.scope.label')}
          value={scopeKey(chosen)}
          onChange={(e) => setChosen(parseScope(e.target.value))}
        >
          <option value="all">{t('export.scope.all')}</option>
          {places?.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
        </SelectField>
      )}
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">{t('export.format.label')}</legend>
        {FORMATS.map((f) => (
          <label key={f} className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="export-format"
              className="mt-0.5 accent-indigo-600"
              checked={format === f}
              onChange={() => setFormat(f)}
            />
            <span>
              {t(`export.format.${f}.label`)}
              <span className="block text-xs text-slate-500">{t(`export.format.${f}.hint`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {summary === null ? (
        <p aria-busy="true">{t('export.counting')}</p>
      ) : (
        <div className="space-y-2 text-sm" data-testid="export-summary">
          <p>
            {t('export.summary', {
              cards: t('counts.card', { count: cards }),
              decks: t('counts.deck', { count: summary.decks }),
            })}
          </p>
          {degraded.length > 0 && (
            <div data-testid="export-degraded">
              <p>{t('export.degraded')}</p>
              <ul className="mt-1 list-disc pl-5">
                {degraded.map(([type, n]) => (
                  <li key={type}>{t(`export.types.${type as DegradedType}`, { n })}</li>
                ))}
              </ul>
            </div>
          )}
          {summary.images > 0 && (
            <p>
              {format === 'apkg' || format === 'studyfox'
                ? t('export.images.included', { n: summary.imagesAvailable, total: summary.images })
                : t('export.images.notInText', { total: summary.images })}
            </p>
          )}
          {summary.plan.archivedDecks > 0 && (
            <p>{t('export.archivedLeftOut', { n: summary.plan.archivedDecks })}</p>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('export.notCarried')}</p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {t('export.failed', { message: error })}
        </p>
      )}
    </Dialog>
  );
}

type DegradedType =
  'true_false' | 'multi_select' | 'order_items' | 'match_pairs' | 'image_question';

/** A button that opens the export dialog for a fixed deck or folder. */
export function ExportButton({ scope }: { scope: ExportScope }) {
  const { t } = useTranslation('importExport');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t('export.open')}</Button>
      {open && <ExportDialog scope={scope} onClose={() => setOpen(false)} />}
    </>
  );
}
