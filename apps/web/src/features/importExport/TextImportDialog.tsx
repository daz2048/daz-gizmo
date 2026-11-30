import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  draftsToBundle,
  parseTextCards,
  type ColumnMap,
  type ImportNotes,
  type TextOptions,
} from '@julia-studyfox/core';
import { SelectField, TextField } from '../../components/Field.tsx';
import { ImportDialog, type ImportPurpose } from './ImportDialog.tsx';
import { validateBundle, type PreparedBundle } from './importBundle.ts';
import { ImportNotesList } from './ImportNotesList.tsx';

type Choice = 'auto' | 'yes' | 'no';
type Separator = 'auto' | 'tab' | 'comma' | 'semicolon' | 'pipe' | 'custom';

const choiceValue = (c: Choice): boolean | undefined => (c === 'auto' ? undefined : c === 'yes');
const NONE = '-1';

/**
 * Imports a table of cards from text: CSV/TSV, an Anki "Notes in plain text" export, Quizlet's text export,
 * or pasted lines. Everything is read here in the browser; the result goes through the usual import preview.
 */
export function TextImportDialog({
  text,
  name,
  defaultDeck,
  onClose,
  purpose = 'import',
}: {
  text: string;
  name: string;
  defaultDeck: string;
  onClose: () => void;
  purpose?: ImportPurpose;
}) {
  const { t } = useTranslation('importExport');
  const now = useRef(Date.now());
  const [separator, setSeparator] = useState<Separator>('auto');
  const [custom, setCustom] = useState(' - ');
  const [header, setHeader] = useState<Choice>('auto');
  const [html, setHtml] = useState<Choice>('auto');
  const [deck, setDeck] = useState(defaultDeck);
  const [picked, setPicked] = useState<Partial<Record<'front' | 'back' | 'deck', string>>>({});

  const parsed = useMemo(() => {
    const columns: Partial<ColumnMap> = {};
    if (picked.front !== undefined) columns.front = Number(picked.front);
    if (picked.back !== undefined) columns.back = Number(picked.back);
    if (picked.deck !== undefined) columns.deck = Number(picked.deck);
    const options: TextOptions = {
      defaultDeck: deck.trim() || defaultDeck,
      separator:
        separator === 'auto' ? undefined : separator === 'custom' ? custom || undefined : separator,
      header: choiceValue(header),
      html: choiceValue(html),
      columns,
    };
    try {
      return { ok: true as const, ...parseTextCards(text, options) };
    } catch (e) {
      return { ok: false as const, message: e instanceof Error ? e.message : String(e) };
    }
  }, [text, separator, custom, header, html, deck, defaultDeck, picked]);

  const prepared = useMemo<PreparedBundle>(() => {
    if (!parsed.ok) return { ok: false, errors: [t('text.error', { message: parsed.message })] };
    if (parsed.drafts.length === 0) return { ok: false, errors: [t('text.noCards')] };
    return validateBundle(draftsToBundle(parsed.drafts, { now: now.current }));
  }, [parsed, t]);

  const columnName = (i: number) =>
    parsed.ok && parsed.table.header?.[i]
      ? `${parsed.table.header[i]} (${t('text.columns.column', { n: i + 1 })})`
      : t('text.columns.column', { n: i + 1 });
  const columnCount = parsed.ok ? parsed.table.columnCount : 0;
  const current = (key: 'front' | 'back' | 'deck') => {
    if (picked[key] !== undefined) return picked[key];
    const detected = parsed.ok ? parsed.table.columns[key] : undefined;
    return String(detected ?? NONE);
  };
  const columnSelect = (key: 'front' | 'back' | 'deck', label: string, optional: boolean) => (
    <SelectField
      label={label}
      value={current(key)}
      onChange={(e) => setPicked((p) => ({ ...p, [key]: e.target.value }))}
    >
      {optional && <option value={NONE}>{t('text.columns.none')}</option>}
      {Array.from({ length: columnCount }, (_, i) => (
        <option key={i} value={String(i)}>
          {columnName(i)}
        </option>
      ))}
    </SelectField>
  );
  const choices = (value: Choice, set: (c: Choice) => void, label: string) => (
    <SelectField label={label} value={value} onChange={(e) => set(e.target.value as Choice)}>
      <option value="auto">{t('text.choice.auto')}</option>
      <option value="yes">{t('text.choice.yes')}</option>
      <option value="no">{t('text.choice.no')}</option>
    </SelectField>
  );

  const notes: ImportNotes | null = parsed.ok ? parsed.notes : null;
  const preview = parsed.ok ? parsed.drafts.slice(0, 4) : [];

  return (
    <ImportDialog
      purpose={purpose}
      title={t('text.title')}
      runSource="text"
      prepared={prepared}
      sourceName={name}
      onClose={onClose}
      options={
        <div className="space-y-3" data-testid="text-import-options">
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label={t('text.separator.label')}
              value={separator}
              onChange={(e) => setSeparator(e.target.value as Separator)}
            >
              {(['auto', 'tab', 'comma', 'semicolon', 'pipe', 'custom'] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`text.separator.${s}`)}
                </option>
              ))}
            </SelectField>
            {separator === 'custom' && (
              <TextField
                label={t('text.separator.customLabel')}
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
              />
            )}
            {choices(header, setHeader, t('text.header'))}
            {choices(html, setHtml, t('text.html'))}
            {columnCount > 0 && columnSelect('front', t('text.columns.question'), false)}
            {columnCount > 1 && columnSelect('back', t('text.columns.answer'), true)}
            {columnCount > 1 && columnSelect('deck', t('text.columns.deck'), true)}
            <TextField
              label={t('text.deckName')}
              hint={t('text.deckNameHint')}
              value={deck}
              onChange={(e) => setDeck(e.target.value)}
            />
          </div>
          {preview.length > 0 && (
            <table className="w-full text-left text-xs" data-testid="text-import-preview">
              <caption className="mb-1 text-left text-sm font-medium">{t('text.preview')}</caption>
              <thead className="text-slate-500">
                <tr>
                  <th className="py-1 pr-2 font-medium">{t('text.columns.question')}</th>
                  <th className="py-1 pr-2 font-medium">{t('text.columns.answer')}</th>
                  <th className="py-1 font-medium">{t('text.columns.deck')}</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((d, i) => (
                  <tr key={i} className="align-top">
                    <td className="max-w-40 truncate py-0.5 pr-2">{d.front}</td>
                    <td className="max-w-40 truncate py-0.5 pr-2">{d.back}</td>
                    <td className="max-w-32 truncate py-0.5">{d.deckPath.join(' › ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {notes && <ImportNotesList notes={notes} />}
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('text.newCardsNote')}</p>
        </div>
      }
    />
  );
}
