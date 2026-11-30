import { cardFace, highlightsOf } from '@julia-studyfox/core';
import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { SelectField } from '../../components/Field.tsx';
import { Markdown } from '../../components/Markdown.tsx';
import { useToast } from '../../components/Toast.tsx';
import { createCard, updateCardContent, type CardDraft } from '../../db/repositories/cards.ts';
import type { CardRow } from '../../db/types.ts';
import { i18n } from '../../i18n/index.ts';
import { initialDrafts, toCardDraft, validateDraft, type EditableType } from './editorDrafts.ts';
import { MarkdownEditor, type MarkdownEditorHandle } from './MarkdownEditor.tsx';
import { NativeCardFields } from './NativeCardFields.tsx';

export const isEditable = (card: CardRow): boolean => card.type !== 'image_question';

/** The card type's name in the active language; call it at render time. */
export const typeLabel = (type: CardRow['type']): string => i18n.t(`cards:types.${type}`);

export interface CardEditorProps {
  deckId: string;
  /** Omit to create a new card. */
  card?: CardRow;
  onSaved?: (card: CardDraft) => void;
  onClose: () => void;
}

export function CardEditor({ deckId, card, onSaved, onClose }: CardEditorProps) {
  if (card && !isEditable(card)) return <ReadOnlyCard card={card} onClose={onClose} />;
  return <Editor deckId={deckId} card={card} onSaved={onSaved} onClose={onClose} />;
}

function ReadOnlyCard({ card, onClose }: { card: CardRow; onClose: () => void }) {
  const { t } = useTranslation('cards');
  const face = cardFace(card);
  return (
    <div className="space-y-3">
      <p
        role="note"
        className="rounded-md bg-amber-100 p-2 text-sm text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
      >
        {t('readOnly.note', { type: typeLabel(card.type) })}
      </p>
      <div>
        <h3 className="text-sm font-medium">{t('readOnly.front')}</h3>
        <Markdown md={face.front} />
      </div>
      <div>
        <h3 className="text-sm font-medium">{t('readOnly.back')}</h3>
        <Markdown md={face.back} />
      </div>
      <div className="flex justify-end">
        <Button onClick={onClose} data-autofocus>
          {t('readOnly.close')}
        </Button>
      </div>
    </div>
  );
}

function Editor({ deckId, card, onSaved, onClose }: CardEditorProps) {
  const { t } = useTranslation('cards');
  const db = useDb();
  const toast = useToast();
  const [type, setType] = useState<EditableType>(
    card && card.type !== 'image_question' ? card.type : 'qa',
  );
  const [fields, setFields] = useState(() => initialDrafts(card));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const firstField = useRef<MarkdownEditorHandle>(null);
  const editing = card !== undefined;

  const save = async (another: boolean) => {
    const problem = validateDraft(type, fields);
    setError(problem);
    if (problem || saving) return;
    setSaving(true);
    try {
      const saved = toCardDraft(type, fields);
      if (card) await updateCardContent(db, card.id, saved);
      else await createCard(db, deckId, saved);
      onSaved?.(saved);
      if (another && !editing) {
        setFields(initialDrafts());
        toast(t('editor.cardAdded'), 'success');
        firstField.current?.focus();
      } else {
        onClose();
      }
    } catch (e) {
      setError(t('editor.saveFailed', { message: e instanceof Error ? e.message : String(e) }));
    } finally {
      setSaving(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void save(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void save(!editing);
    }
  };

  const answerHasHighlight = highlightsOf(fields.qa.answer).length > 0;
  const help = t(editing ? 'editor.helpEdit' : 'editor.helpNew');
  const keyboardHint = help.search(/(?:Ctrl|Strg)\/Cmd/);

  return (
    <form onSubmit={onSubmit} onKeyDown={onKeyDown} className="space-y-4" noValidate>
      {!editing && (
        <SelectField
          label={t('editor.cardType')}
          value={type}
          onChange={(e) => setType(e.target.value as EditableType)}
        >
          <option value="qa">{typeLabel('qa')}</option>
          <option value="fill_blanks">{typeLabel('fill_blanks')}</option>
          <option value="true_false">{typeLabel('true_false')}</option>
          <option value="multi_select">{typeLabel('multi_select')}</option>
          <option value="order_items">{typeLabel('order_items')}</option>
          <option value="match_pairs">{typeLabel('match_pairs')}</option>
        </SelectField>
      )}
      {type === 'qa' ? (
        <>
          <MarkdownEditor
            ref={firstField}
            label={t('editor.question')}
            value={fields.qa.question}
            onChange={(question) => setFields((f) => ({ ...f, qa: { ...f.qa, question } }))}
          />
          <MarkdownEditor
            label={t('editor.answer')}
            value={fields.qa.answer}
            onChange={(answer) => setFields((f) => ({ ...f, qa: { ...f.qa, answer } }))}
            hint={answerHasHighlight ? undefined : t('editor.answerHint')}
          />
        </>
      ) : type === 'fill_blanks' ? (
        <MarkdownEditor
          ref={firstField}
          label={t('editor.text')}
          value={fields.fill_blanks.text}
          onChange={(text) => setFields((f) => ({ ...f, fill_blanks: { ...f.fill_blanks, text } }))}
          hint={t('editor.textHint')}
        />
      ) : (
        <NativeCardFields
          type={type}
          fields={fields}
          setFields={setFields}
          firstField={firstField}
        />
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {keyboardHint < 0 ? (
          help
        ) : (
          <>
            {help.slice(0, keyboardHint)}
            <span className="pointer-coarse:hidden">{help.slice(keyboardHint)}</span>
          </>
        )}
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose}>{t('editor.cancel')}</Button>
        {!editing && (
          <Button onClick={() => void save(true)} disabled={saving}>
            {t('editor.saveAnother')}
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={saving}>
          {editing ? t('editor.saveChanges') : t('editor.saveCard')}
        </Button>
      </div>
    </form>
  );
}
