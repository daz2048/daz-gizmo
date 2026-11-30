import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ImportNotes } from '@julia-studyfox/core';
import { readBlob } from '../../lib/binary.ts';
import { apkgToBundle } from './anki/apkgBundle.ts';
import { ApkgError } from './anki/readApkg.ts';
import { loadSqlJs } from './anki/sqlite.ts';
import { ImportDialog } from './ImportDialog.tsx';
import type { PreparedBundle } from './importBundle.ts';
import { ImportNotesList } from './ImportNotesList.tsx';

/** Imports an Anki deck package (`.apkg` exported with "Support older Anki versions"): content only, every card starts as new. */
export default function ApkgImportDialog({ file, onClose }: { file: File; onClose: () => void }) {
  const { t } = useTranslation('importExport');
  const [prepared, setPrepared] = useState<PreparedBundle | null>(null);
  const [notes, setNotes] = useState<ImportNotes | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [SQL, bytes] = await Promise.all([loadSqlJs(), readBlob(file)]);
        const result = await apkgToBundle(new Uint8Array(bytes), SQL);
        if (cancelled) return;
        setNotes(result.notes);
        setPrepared(
          result.prepared ?? { ok: false, errors: [t('apkg.noCards', { n: result.noteCount })] },
        );
      } catch (e) {
        if (cancelled) return;
        const code = e instanceof ApkgError ? e.code : 'unreadable';
        setPrepared({ ok: false, errors: [t(`errors.apkg.${code}`)] });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file, t]);

  return (
    <ImportDialog
      purpose="import"
      title={t('apkg.title')}
      runSource="anki-apkg"
      prepared={prepared}
      sourceName={file.name}
      onClose={onClose}
      options={
        <>
          {prepared?.ok && (
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('apkg.newCardsNote')}</p>
          )}
          {notes && <ImportNotesList notes={notes} />}
        </>
      }
    />
  );
}
