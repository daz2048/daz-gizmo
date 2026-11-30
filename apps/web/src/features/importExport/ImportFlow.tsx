import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { ImportDialog } from './ImportDialog.tsx';
import { TextImportDialog } from './TextImportDialog.tsx';
import { deckNameFromFile, sniffImportFile, type SniffedFile } from './sniffImportFile.ts';

// Loaded on demand: it brings in the zip and SQLite readers, which most imports never need.
const ApkgImportDialog = lazy(() => import('./ApkgImportDialog.tsx'));

/**
 * One entry point for "import a file": looks at what the file is and opens the matching dialog
 * (a bundle or backup, a CSV/TSV/Anki text table, or an Anki package).
 */
export function ImportFlow({ file, onClose }: { file: File; onClose: () => void }) {
  const { t } = useTranslation('importExport');
  const [sniffed, setSniffed] = useState<SniffedFile | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSniffed(null);
    void sniffImportFile(file).then((r) => !cancelled && setSniffed(r));
    return () => {
      cancelled = true;
    };
  }, [file]);

  if (!sniffed) return null;
  switch (sniffed.kind) {
    case 'bundle':
      return <ImportDialog file={file} purpose="import" onClose={onClose} />;
    case 'text':
      return (
        <TextImportDialog
          text={sniffed.text ?? ''}
          name={file.name}
          defaultDeck={deckNameFromFile(file.name)}
          onClose={onClose}
        />
      );
    case 'apkg':
      return (
        <Suspense fallback={null}>
          <ApkgImportDialog file={file} onClose={onClose} />
        </Suspense>
      );
    default:
      return (
        <Dialog
          title={t('dialog.title.unsupported')}
          onClose={onClose}
          footer={
            <Button onClick={onClose} data-autofocus>
              {t('dialog.close')}
            </Button>
          }
        >
          <p role="alert" className="text-sm" data-testid="unsupported-file">
            {t(`errors.unsupported.${sniffed.reason ?? 'binary'}`)}
          </p>
        </Dialog>
      );
  }
}
