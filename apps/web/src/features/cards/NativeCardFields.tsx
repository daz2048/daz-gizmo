import { MAX_MATCH_PAIRS } from '@julia-studyfox/core';
import { useLayoutEffect, useRef, type Dispatch, type Ref, type SetStateAction } from 'react';
import { Button } from '../../components/Button.tsx';
import { CheckboxField, SelectField } from '../../components/Field.tsx';
import { itemRow, optionRow, pairRow, type Drafts, type EditableType } from './editorDrafts.ts';
import { MarkdownEditor, type MarkdownEditorHandle } from './MarkdownEditor.tsx';

type NativeType = Exclude<EditableType, 'qa' | 'fill_blanks'>;

export function NativeCardFields({
  type,
  fields,
  setFields,
  firstField,
}: {
  type: NativeType;
  fields: Drafts;
  setFields: Dispatch<SetStateAction<Drafts>>;
  firstField: Ref<MarkdownEditorHandle>;
}) {
  const container = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<number | 'add' | null>(null);
  useLayoutEffect(() => {
    if (pendingFocus.current === null) return;
    const selector =
      pendingFocus.current === 'add'
        ? '[data-add-row]'
        : `[data-row-id="${pendingFocus.current}"] textarea`;
    container.current?.querySelector<HTMLElement>(selector)?.focus();
    pendingFocus.current = null;
  }, [fields]);

  const focusAfterRemoval = (ids: number[], index: number) => {
    pendingFocus.current = ids[index + 1] ?? ids[index - 1] ?? 'add';
  };

  if (type === 'true_false') {
    return (
      <>
        <MarkdownEditor
          ref={firstField}
          label="Statement"
          value={fields.true_false.statement}
          onChange={(statement) =>
            setFields((f) => ({ ...f, true_false: { ...f.true_false, statement } }))
          }
        />
        <SelectField
          label="Correct answer"
          value={fields.true_false.answer}
          onChange={(e) => {
            const answer = e.target.value;
            setFields((f) => ({
              ...f,
              true_false: { ...f.true_false, answer },
            }));
          }}
        >
          <option value="">Choose an answer</option>
          <option value="true">True</option>
          <option value="false">False</option>
        </SelectField>
      </>
    );
  }

  if (type === 'multi_select') {
    const { question, options } = fields.multi_select;
    return (
      <div ref={container} className="space-y-4">
        <MarkdownEditor
          ref={firstField}
          label="Question"
          value={question}
          onChange={(question) =>
            setFields((f) => ({ ...f, multi_select: { ...f.multi_select, question } }))
          }
        />
        {options.map((option, index) => (
          <div key={option.id} data-row-id={option.id} className="space-y-2">
            <MarkdownEditor
              label={`Option ${index + 1}`}
              value={option.text}
              onChange={(text) =>
                setFields((f) => ({
                  ...f,
                  multi_select: {
                    ...f.multi_select,
                    options: f.multi_select.options.map((o) =>
                      o.id === option.id ? { ...o, text } : o,
                    ),
                  },
                }))
              }
            />
            <CheckboxField
              label={`Option ${index + 1} is correct`}
              checked={option.correct}
              onChange={(e) => {
                const correct = e.target.checked;
                setFields((f) => ({
                  ...f,
                  multi_select: {
                    ...f.multi_select,
                    options: f.multi_select.options.map((o) =>
                      o.id === option.id ? { ...o, correct } : o,
                    ),
                  },
                }));
              }}
            />
            <Button
              onClick={() => {
                focusAfterRemoval(
                  options.map((o) => o.id),
                  index,
                );
                setFields((f) => ({
                  ...f,
                  multi_select: {
                    ...f.multi_select,
                    options: f.multi_select.options.filter((o) => o.id !== option.id),
                  },
                }));
              }}
            >
              Remove option {index + 1}
            </Button>
          </div>
        ))}
        <Button
          data-add-row
          onClick={() =>
            setFields((f) => ({
              ...f,
              multi_select: {
                ...f.multi_select,
                options: [...f.multi_select.options, optionRow()],
              },
            }))
          }
        >
          Add option
        </Button>
      </div>
    );
  }

  if (type === 'order_items') {
    const { prompt, items } = fields.order_items;
    return (
      <div ref={container} className="space-y-4">
        <MarkdownEditor
          ref={firstField}
          label="Prompt"
          value={prompt}
          onChange={(prompt) =>
            setFields((f) => ({ ...f, order_items: { ...f.order_items, prompt } }))
          }
          hint="Enter items in the correct order."
        />
        {items.map((item, index) => (
          <div key={item.id} data-row-id={item.id} className="space-y-2">
            <MarkdownEditor
              label={`Item ${index + 1}`}
              value={item.text}
              onChange={(text) =>
                setFields((f) => ({
                  ...f,
                  order_items: {
                    ...f.order_items,
                    items: f.order_items.items.map((i) => (i.id === item.id ? { ...i, text } : i)),
                  },
                }))
              }
            />
            <div className="flex flex-wrap gap-2">
              {([-1, 1] as const).map((direction) => (
                <Button
                  key={direction}
                  disabled={index + direction < 0 || index + direction >= items.length}
                  onClick={() =>
                    setFields((f) => {
                      const next = [...f.order_items.items];
                      const target = next[index + direction];
                      const current = next[index];
                      if (target && current) {
                        next[index] = target;
                        next[index + direction] = current;
                      }
                      return { ...f, order_items: { ...f.order_items, items: next } };
                    })
                  }
                >
                  Move item {index + 1} {direction === -1 ? 'up' : 'down'}
                </Button>
              ))}
              <Button
                onClick={() => {
                  focusAfterRemoval(
                    items.map((i) => i.id),
                    index,
                  );
                  setFields((f) => ({
                    ...f,
                    order_items: {
                      ...f.order_items,
                      items: f.order_items.items.filter((i) => i.id !== item.id),
                    },
                  }));
                }}
              >
                Remove item {index + 1}
              </Button>
            </div>
          </div>
        ))}
        <Button
          data-add-row
          onClick={() =>
            setFields((f) => ({
              ...f,
              order_items: { ...f.order_items, items: [...f.order_items.items, itemRow()] },
            }))
          }
        >
          Add item
        </Button>
      </div>
    );
  }

  const { prompt, pairs } = fields.match_pairs;
  return (
    <div ref={container} className="space-y-4">
      <MarkdownEditor
        ref={firstField}
        label="Prompt (optional)"
        value={prompt}
        onChange={(prompt) =>
          setFields((f) => ({ ...f, match_pairs: { ...f.match_pairs, prompt } }))
        }
      />
      {pairs.map((pair, index) => (
        <div key={pair.id} data-row-id={pair.id} className="space-y-2">
          {(['left', 'right'] as const).map((side) => (
            <MarkdownEditor
              key={side}
              label={`Pair ${index + 1} ${side}`}
              value={pair[side]}
              onChange={(value) =>
                setFields((f) => ({
                  ...f,
                  match_pairs: {
                    ...f.match_pairs,
                    pairs: f.match_pairs.pairs.map((p) =>
                      p.id === pair.id ? { ...p, [side]: value } : p,
                    ),
                  },
                }))
              }
            />
          ))}
          <Button
            onClick={() => {
              focusAfterRemoval(
                pairs.map((p) => p.id),
                index,
              );
              setFields((f) => ({
                ...f,
                match_pairs: {
                  ...f.match_pairs,
                  pairs: f.match_pairs.pairs.filter((p) => p.id !== pair.id),
                },
              }));
            }}
          >
            Remove pair {index + 1}
          </Button>
        </div>
      ))}
      <Button
        data-add-row
        disabled={pairs.length >= MAX_MATCH_PAIRS}
        onClick={() =>
          setFields((f) => ({
            ...f,
            match_pairs: { ...f.match_pairs, pairs: [...f.match_pairs.pairs, pairRow()] },
          }))
        }
      >
        Add pair
      </Button>
      <p className="text-xs text-slate-500">Up to {MAX_MATCH_PAIRS} pairs per card.</p>
    </div>
  );
}
