import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { TextAreaField } from '../../components/Field.tsx';
import { TextImportDialog } from './TextImportDialog.tsx';

/** Paste lines of "question, answer" (a spreadsheet selection, a Quizlet export, an Anki text export) to import as cards. */
export function PasteImportDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('importExport');
  const [text, setText] = useState('');
  const [step, setStep] = useState<'paste' | 'options'>('paste');

  if (step === 'options') {
    return (
      <TextImportDialog
        text={text}
        name={t('paste.sourceName')}
        defaultDeck={t('paste.defaultDeck')}
        onClose={onClose}
      />
    );
  }
  return (
    <Dialog
      wide
      title={t('paste.title')}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t('dialog.cancel')}</Button>
          <Button
            variant="primary"
            disabled={text.trim() === ''}
            onClick={() => setStep('options')}
          >
            {t('paste.continue')}
          </Button>
        </>
      }
    >
      <TextAreaField
        label={t('paste.label')}
        hint={t('paste.hint')}
        rows={10}
        value={text}
        onChange={(e) => setText(e.target.value)}
        data-autofocus
        data-testid="paste-input"
      />
    </Dialog>
  );
}
