import { cardFace, highlightsOf } from '@daz-gizmo/core';
import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { SelectField } from '../../components/Field.tsx';
import { Markdown } from '../../components/Markdown.tsx';
import { useToast } from '../../components/Toast.tsx';
import { createCard, updateCardContent, type CardDraft } from '../../db/repositories/cards.ts';
import type { CardRow } from '../../db/types.ts';
import { MarkdownEditor, type MarkdownEditorHandle } from './MarkdownEditor.tsx';

type EditableType = 'qa' | 'fill_blanks';

export const isEditable = (card: CardRow): boolean =>
  card.type === 'qa' || card.type === 'fill_blanks';

export const TYPE_LABELS: Record<CardRow['type'], string> = {
  qa: 'Question & answer',
  fill_blanks: 'Fill in the blanks',
  multi_select: 'Multi-select',
  order_items: 'Order items',
  match_pairs: 'Match pairs',
  true_false: 'True / false',
  image_question: 'Image question',
};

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
  const face = cardFace(card);
  return (
    <div className="space-y-3">
      <p
        role="note"
        className="rounded-md bg-amber-100 p-2 text-sm text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
      >
        {TYPE_LABELS[card.type]} cards can be imported, listed and studied, but the editor for them
        is coming later.
      </p>
      <div>
        <h3 className="text-sm font-medium">Front</h3>
        <Markdown md={face.front} />
      </div>
      <div>
        <h3 className="text-sm font-medium">Back</h3>
        <Markdown md={face.back} />
      </div>
      <div className="flex justify-end">
        <Button onClick={onClose} data-autofocus>
          Close
        </Button>
      </div>
    </div>
  );
}

function initialFields(card: CardRow | undefined) {
  if (card?.type === 'qa')
    return { question: card.content.question.md, answer: card.content.answer?.md ?? '', text: '' };
  if (card?.type === 'fill_blanks') return { question: '', answer: '', text: card.content.text.md };
  return { question: '', answer: '', text: '' };
}

function Editor({ deckId, card, onSaved, onClose }: CardEditorProps) {
  const db = useDb();
  const toast = useToast();
  const [type, setType] = useState<EditableType>(
    card?.type === 'fill_blanks' ? 'fill_blanks' : 'qa',
  );
  const [fields, setFields] = useState(() => initialFields(card));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const firstField = useRef<MarkdownEditorHandle>(null);
  const editing = card !== undefined;

  const draft = (): CardDraft =>
    type === 'qa'
      ? {
          type: 'qa',
          content: {
            question: { md: fields.question },
            ...(fields.answer.trim() ? { answer: { md: fields.answer } } : {}),
          },
        }
      : { type: 'fill_blanks', content: { text: { md: fields.text } } };

  const validate = (): string | null => {
    if (type === 'qa' && !fields.question.trim()) return 'Enter a question.';
    if (type === 'fill_blanks' && !fields.text.trim()) return 'Enter the text for this card.';
    if (type === 'fill_blanks' && highlightsOf(fields.text).length === 0) {
      return 'Highlight at least one word or phrase: highlights become the blanks.';
    }
    return null;
  };

  const save = async (another: boolean) => {
    const problem = validate();
    setError(problem);
    if (problem || saving) return;
    setSaving(true);
    try {
      const saved = draft();
      if (card) await updateCardContent(db, card.id, saved);
      else await createCard(db, deckId, saved);
      onSaved?.(saved);
      if (another && !editing) {
        setFields({ question: '', answer: '', text: '' });
        toast('Card added', 'success');
        firstField.current?.focus();
      } else {
        onClose();
      }
    } catch (e) {
      setError(`Could not save: ${e instanceof Error ? e.message : String(e)}`);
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

  const answerHasHighlight = highlightsOf(fields.answer).length > 0;

  return (
    <form onSubmit={onSubmit} onKeyDown={onKeyDown} className="space-y-4" noValidate>
      {!editing && (
        <SelectField
          label="Card type"
          value={type}
          onChange={(e) => setType(e.target.value as EditableType)}
        >
          <option value="qa">{TYPE_LABELS.qa}</option>
          <option value="fill_blanks">{TYPE_LABELS.fill_blanks}</option>
        </SelectField>
      )}
      {type === 'qa' ? (
        <>
          <MarkdownEditor
            ref={firstField}
            label="Question"
            value={fields.question}
            onChange={(question) => setFields((f) => ({ ...f, question }))}
          />
          <MarkdownEditor
            label="Answer"
            value={fields.answer}
            onChange={(answer) => setFields((f) => ({ ...f, answer }))}
            hint={
              answerHasHighlight
                ? undefined
                : 'Highlight the key words in the answer: they are blanked when you study. Without highlights the card is a plain flashcard.'
            }
          />
        </>
      ) : (
        <MarkdownEditor
          ref={firstField}
          label="Text"
          value={fields.text}
          onChange={(text) => setFields((f) => ({ ...f, text }))}
          hint="Select words and press Highlight to turn them into blanks."
        />
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Markdown and LaTeX ($x^2$) are supported. Paste or drop an image to attach it.
        Ctrl/Cmd+Enter saves{editing ? '' : ' and starts the next card'}. Ctrl/Cmd+H highlights.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        {!editing && (
          <Button onClick={() => void save(true)} disabled={saving}>
            Save &amp; add another
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={saving}>
          {editing ? 'Save changes' : 'Save card'}
        </Button>
      </div>
    </form>
  );
}
