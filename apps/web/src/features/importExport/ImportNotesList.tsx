import { useTranslation } from 'react-i18next';
import type { ImportNotes } from '@julia-studyfox/core';

/** What the conversion left out or changed, so nothing is dropped without being said. */
export function ImportNotesList({ notes }: { notes: ImportNotes }) {
  const { t } = useTranslation('importExport');
  const lines: string[] = [];
  const add = (
    key:
      | 'hintsDropped'
      | 'soundsDropped'
      | 'imagesMissing'
      | 'tablesFlattened'
      | 'emptyRows'
      | 'reversedOneWay',
    n: number,
  ) => {
    if (n > 0) lines.push(t(`notes.${key}`, { n }));
  };
  add('hintsDropped', notes.hintsDropped);
  add('soundsDropped', notes.soundsDropped);
  add('imagesMissing', notes.imagesMissing);
  add('tablesFlattened', notes.tablesFlattened);
  add('emptyRows', notes.emptyRows);
  add('reversedOneWay', notes.reversedOneWay);
  for (const [type, n] of Object.entries(notes.skippedNoteTypes).sort()) {
    lines.push(t('notes.skippedNoteType', { n, type }));
  }
  if (lines.length === 0) return null;
  return (
    <div className="text-sm" data-testid="import-notes">
      <p className="font-medium">{t('notes.heading')}</p>
      <ul className="mt-1 list-disc pl-5 text-slate-700 dark:text-slate-300">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}
