import {
  forwardRef,
  useDeferredValue,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { inputClass } from '../../components/Field.tsx';
import { Markdown } from '../../components/Markdown.tsx';
import { useToast } from '../../components/Toast.tsx';
import { putMediaBlob } from '../../db/repositories/media.ts';
import { imageMarkdown, insertText, toggleHighlight, type EditResult } from './editing.ts';

export interface MarkdownEditorHandle {
  focus(): void;
}

export interface MarkdownEditorProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  hint?: ReactNode;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** Markdown textarea with a Highlight button (Ctrl/Cmd+H), image paste/drop and a live preview. */
export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(
  function MarkdownEditor({ label, value, onChange, rows = 4, placeholder, hint }, handle) {
    const { t } = useTranslation('cards');
    const id = useId();
    const db = useDb();
    const toast = useToast();
    const textarea = useRef<HTMLTextAreaElement>(null);
    const fileInput = useRef<HTMLInputElement>(null);
    const pendingSelection = useRef<[number, number] | null>(null);
    const latest = useRef(value);
    latest.current = value;
    const preview = useDeferredValue(value);

    useImperativeHandle(handle, () => ({ focus: () => textarea.current?.focus() }));

    // The textarea is controlled, so the selection can only be restored after React re-renders.
    useLayoutEffect(() => {
      const sel = pendingSelection.current;
      if (!sel || !textarea.current) return;
      pendingSelection.current = null;
      textarea.current.focus();
      textarea.current.setSelectionRange(sel[0], sel[1]);
    });

    const apply = (result: EditResult) => {
      pendingSelection.current = [result.selectionStart, result.selectionEnd];
      latest.current = result.value;
      onChange(result.value);
    };

    const highlight = () => {
      const ta = textarea.current;
      if (ta) apply(toggleHighlight(ta.value, ta.selectionStart, ta.selectionEnd));
    };

    const addImages = async (files: File[]) => {
      const images = files.filter((f) => f.type.startsWith('image/'));
      if (images.length === 0) return;
      const ta = textarea.current;
      const start = ta?.selectionStart ?? latest.current.length;
      const end = ta?.selectionEnd ?? start;
      try {
        const rows = await Promise.all(images.map((file) => putMediaBlob(db, file)));
        apply(
          insertText(latest.current, start, end, rows.map((r) => imageMarkdown(r.id)).join('\n')),
        );
      } catch (e) {
        toast(
          t('markdown.imageFailed', { message: e instanceof Error ? e.message : String(e) }),
          'error',
        );
      }
    };

    const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        highlight();
      }
    };

    const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
      const files = [...e.clipboardData.files];
      if (files.some((f) => f.type.startsWith('image/'))) {
        e.preventDefault();
        void addImages(files);
      }
    };

    const onDrop = (e: DragEvent<HTMLTextAreaElement>) => {
      const files = [...e.dataTransfer.files];
      if (files.some((f) => f.type.startsWith('image/'))) {
        e.preventDefault();
        void addImages(files);
      }
    };

    return (
      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <label htmlFor={id} className="text-sm font-medium">
            {label}
          </label>
          <div className="flex gap-1">
            <Button
              size="sm"
              onClick={highlight}
              title={t('markdown.highlightTitle', { shortcut: `${isMac ? '⌘' : 'Ctrl'}+H` })}
            >
              <mark className="rounded bg-green-500/30 px-1 text-inherit">
                {t('markdown.highlight')}
              </mark>
            </Button>
            <Button size="sm" onClick={() => fileInput.current?.click()}>
              {t('markdown.addImage')}
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                void addImages([...(e.target.files ?? [])]);
                e.target.value = '';
              }}
            />
          </div>
        </div>
        <textarea
          id={id}
          ref={textarea}
          rows={rows}
          value={value}
          placeholder={placeholder}
          className={`${inputClass} font-mono`}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onDrop={onDrop}
        />
        {hint && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
        <div
          className="mt-2 min-h-10 rounded-md border border-dashed border-slate-300 p-2 text-sm dark:border-slate-600"
          aria-label={t('markdown.preview', { label })}
        >
          {preview.trim() ? (
            <Markdown md={preview} />
          ) : (
            <span className="text-slate-400">{t('markdown.previewEmpty')}</span>
          )}
        </div>
      </div>
    );
  },
);
