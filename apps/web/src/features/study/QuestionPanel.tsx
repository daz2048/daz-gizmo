import {
  gradeMatch,
  gradeMultiSelect,
  gradeOrder,
  gradeTrueFalse,
  gradeTyping,
  ratingForResult,
  ratingForScore,
  type BlankGrade,
  type CardScheduler,
  type Question,
  type RatingValue,
} from '@julia-studyfox/core';
import { useMemo, useState } from 'react';
import { Button } from '../../components/Button.tsx';
import { Markdown } from '../../components/Markdown.tsx';
import { formatInterval } from '../../lib/format.ts';
import { isTextEntry, useWindowKeydown } from '../../lib/hooks.ts';
import type { QueueItem } from './queue.ts';
import { previewIntervals } from './answer.ts';

export type AnswerResult =
  | { kind: 'typing'; typed: string[] }
  | { kind: 'multiple_choice'; chosen: number }
  | { kind: 'flashcard'; rating: RatingValue }
  | { kind: 'true_false'; answer: boolean }
  | { kind: 'multi_select'; chosen: number[] }
  /** `arrangement[k]` is the index into the question's `items` placed at position `k`. */
  | { kind: 'order_items'; arrangement: number[] }
  /** `chosen[i]` is the index into the question's `rights` picked for left item `i`. */
  | { kind: 'match_pairs'; chosen: (number | null)[] };

export interface Verdict {
  rating: RatingValue;
  correct: boolean;
  /** Typing only: how each blank went. */
  perBlank?: BlankGrade[];
  exact?: boolean;
  /** Order and match only: how many positions or pairs were right. */
  score?: { right: number; total: number };
}

/**
 * Turns what the user did into a rating: typing via core's grader, choices 3 or 1, and order or match
 * by the share that was right.
 */
export function judge(question: Question, result: AnswerResult): Verdict {
  if (question.kind === 'typing' && result.kind === 'typing') {
    const grade = gradeTyping(question.answers, result.typed);
    return {
      rating: ratingForResult(grade),
      correct: grade.correct,
      perBlank: grade.perBlank,
      exact: grade.exact,
    };
  }
  if (question.kind === 'multiple_choice' && result.kind === 'multiple_choice') {
    const correct = result.chosen === question.correctIndex;
    return { rating: correct ? 3 : 1, correct };
  }
  if (question.kind === 'true_false' && result.kind === 'true_false') {
    const correct = gradeTrueFalse(question.answer, result.answer);
    return { rating: correct ? 3 : 1, correct };
  }
  if (question.kind === 'multi_select' && result.kind === 'multi_select') {
    const correct = gradeMultiSelect(question.correct, result.chosen);
    return { rating: correct ? 3 : 1, correct };
  }
  if (question.kind === 'order_items' && result.kind === 'order_items') {
    const grade = gradeOrder(question.solution, question.items, result.arrangement);
    return {
      rating: ratingForScore(grade.right, grade.total),
      correct: grade.correct,
      score: { right: grade.right, total: grade.total },
    };
  }
  if (question.kind === 'match_pairs' && result.kind === 'match_pairs') {
    const grade = gradeMatch(question.solution, question.rights, result.chosen);
    return {
      rating: ratingForScore(grade.right, grade.total),
      correct: grade.correct,
      score: { right: grade.right, total: grade.total },
    };
  }
  if (result.kind === 'flashcard') return { rating: result.rating, correct: result.rating > 1 };
  throw new Error(`Answer of kind ${result.kind} does not fit a ${question.kind} question`);
}

const RATINGS: { value: RatingValue; label: string }[] = [
  { value: 1, label: 'Again' },
  { value: 2, label: 'Hard' },
  { value: 3, label: 'Good' },
  { value: 4, label: 'Easy' },
];

interface QuestionPanelProps {
  question: Question;
  item: QueueItem;
  scheduler: CardScheduler;
  now: () => number;
  disabled: boolean;
  onAnswer: (result: AnswerResult) => void;
}

/** One question: local input state lives here, so the parent keys it to reset between cards. */
export function QuestionPanel({
  question,
  item,
  scheduler,
  now,
  disabled,
  onAnswer,
}: QuestionPanelProps) {
  if (question.kind === 'typing')
    return <TypingPanel question={question} disabled={disabled} onAnswer={onAnswer} />;
  if (question.kind === 'multiple_choice') {
    return <ChoicePanel question={question} disabled={disabled} onAnswer={onAnswer} />;
  }
  if (question.kind === 'true_false')
    return <TrueFalsePanel question={question} disabled={disabled} onAnswer={onAnswer} />;
  if (question.kind === 'multi_select')
    return <MultiSelectPanel question={question} disabled={disabled} onAnswer={onAnswer} />;
  if (question.kind === 'order_items')
    return <OrderPanel question={question} disabled={disabled} onAnswer={onAnswer} />;
  if (question.kind === 'match_pairs')
    return <MatchPanel question={question} disabled={disabled} onAnswer={onAnswer} />;
  return (
    <FlashcardPanel
      question={question}
      item={item}
      scheduler={scheduler}
      now={now}
      disabled={disabled}
      onAnswer={onAnswer}
    />
  );
}

function TypingPanel({
  question,
  disabled,
  onAnswer,
}: {
  question: Extract<Question, { kind: 'typing' }>;
  disabled: boolean;
  onAnswer: (r: AnswerResult) => void;
}) {
  const [typed, setTyped] = useState<string[]>(() => question.answers.map(() => ''));
  const submit = (values: string[]) => {
    if (!disabled) onAnswer({ kind: 'typing', typed: values });
  };
  return (
    <form
      data-question-kind="typing"
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(typed);
      }}
    >
      <div className="rounded-lg bg-white p-4 dark:bg-slate-900">
        <Markdown md={question.prompt} />
      </div>
      <div className="space-y-2">
        {question.answers.map((_, i) => (
          <div key={i}>
            <label htmlFor={`blank-${i}`} className="mb-1 block text-sm font-medium">
              {question.answers.length === 1 ? 'Fill in the blank' : `Blank ${i + 1}`}
            </label>
            <input
              id={`blank-${i}`}
              autoFocus={i === 0}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              value={typed[i] ?? ''}
              onChange={(e) => setTyped((t) => t.map((v, j) => (j === i ? e.target.value : v)))}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800"
            />
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={disabled}>
          Check <span className="text-xs opacity-80">(Enter)</span>
        </Button>
        <Button disabled={disabled} onClick={() => submit(question.answers.map(() => ''))}>
          I don’t know
        </Button>
      </div>
    </form>
  );
}

function ChoicePanel({
  question,
  disabled,
  onAnswer,
}: {
  question: Extract<Question, { kind: 'multiple_choice' }>;
  disabled: boolean;
  onAnswer: (r: AnswerResult) => void;
}) {
  const choose = (chosen: number) => {
    if (!disabled && chosen >= 0 && chosen < question.options.length)
      onAnswer({ kind: 'multiple_choice', chosen });
  };
  useWindowKeydown((e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTextEntry(e.target)) return;
    if (/^[1-9]$/.test(e.key)) choose(Number(e.key) - 1);
  });
  return (
    <div data-question-kind="multiple_choice" className="space-y-4">
      <div className="rounded-lg bg-white p-4 dark:bg-slate-900">
        <Markdown md={question.prompt} />
      </div>
      <ul className="grid gap-2" aria-label="Answer options">
        {question.options.map((option, i) => (
          <li key={i}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => choose(i)}
              className="flex w-full items-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-3 text-left hover:border-indigo-500 hover:bg-indigo-50 dark:border-slate-600 dark:bg-slate-900 dark:hover:bg-slate-800"
            >
              <kbd className="rounded border border-slate-300 px-1.5 text-xs dark:border-slate-600">
                {i + 1}
              </kbd>
              <span>{option}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

type PanelProps<K extends Question['kind']> = {
  question: Extract<Question, { kind: K }>;
  disabled: boolean;
  onAnswer: (r: AnswerResult) => void;
};

const panelClass = 'rounded-lg bg-white p-4 dark:bg-slate-900';
const rowClass =
  'flex w-full items-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-3 text-left dark:border-slate-600 dark:bg-slate-900';

/** Enter checks the answer when nothing is focused; a focused button or field handles Enter itself. */
function useCheckOnEnter(check: () => void) {
  useWindowKeydown((e) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || e.target !== document.body) {
      return;
    }
    e.preventDefault();
    check();
  });
}

function TrueFalsePanel({ question, disabled, onAnswer }: PanelProps<'true_false'>) {
  const answer = (value: boolean) => {
    if (!disabled) onAnswer({ kind: 'true_false', answer: value });
  };
  useWindowKeydown((e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTextEntry(e.target)) return;
    const key = e.key.toLowerCase();
    if (key === 't' || key === '1') answer(true);
    else if (key === 'f' || key === '2') answer(false);
  });
  return (
    <div data-question-kind="true_false" className="space-y-4">
      <div className={panelClass}>
        <p className="mb-2 text-sm text-slate-600 dark:text-slate-400">True or false?</p>
        <Markdown md={question.statement} />
      </div>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Your answer">
        {[true, false].map((value) => (
          <Button key={String(value)} disabled={disabled} onClick={() => answer(value)}>
            <kbd className="rounded border border-slate-400 px-1 text-xs">{value ? 'T' : 'F'}</kbd>
            {value ? 'True' : 'False'}
          </Button>
        ))}
      </div>
    </div>
  );
}

function MultiSelectPanel({ question, disabled, onAnswer }: PanelProps<'multi_select'>) {
  const [chosen, setChosen] = useState<number[]>([]);
  const toggle = (i: number) =>
    setChosen((c) => (c.includes(i) ? c.filter((x) => x !== i) : [...c, i]));
  const submit = (values: number[]) => {
    if (!disabled) onAnswer({ kind: 'multi_select', chosen: values });
  };
  useWindowKeydown((e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTextEntry(e.target)) return;
    if (/^[1-9]$/.test(e.key) && Number(e.key) <= question.options.length) {
      toggle(Number(e.key) - 1);
    }
  });
  useCheckOnEnter(() => chosen.length > 0 && submit(chosen));
  return (
    <form
      data-question-kind="multi_select"
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(chosen);
      }}
    >
      <div className={panelClass}>
        <Markdown md={question.prompt} />
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Select all that apply.</p>
      </div>
      <ul className="grid gap-2" aria-label="Answer options">
        {question.options.map((option, i) => (
          <li key={i}>
            <label className={`${rowClass} cursor-pointer hover:border-indigo-500`}>
              <input
                type="checkbox"
                checked={chosen.includes(i)}
                disabled={disabled}
                onChange={() => toggle(i)}
              />
              <kbd className="rounded border border-slate-300 px-1.5 text-xs dark:border-slate-600">
                {i + 1}
              </kbd>
              <Markdown md={option} />
            </label>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={disabled || chosen.length === 0}>
          Check <span className="text-xs opacity-80">(Enter)</span>
        </Button>
        <Button disabled={disabled} onClick={() => submit([])}>
          I don’t know
        </Button>
      </div>
    </form>
  );
}

function OrderPanel({ question, disabled, onAnswer }: PanelProps<'order_items'>) {
  const [arrangement, setArrangement] = useState<number[]>(() => question.items.map((_, i) => i));
  const move = (from: number, to: number) =>
    setArrangement((a) => {
      const next = [...a];
      [next[from], next[to]] = [next[to] as number, next[from] as number];
      return next;
    });
  const submit = () => {
    if (!disabled) onAnswer({ kind: 'order_items', arrangement });
  };
  useCheckOnEnter(submit);
  return (
    <form
      data-question-kind="order_items"
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className={panelClass}>
        <Markdown md={question.prompt} />
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Put the items in the right order.
        </p>
      </div>
      <ol className="grid gap-2" aria-label="Items in your order">
        {arrangement.map((itemIndex, position) => (
          <li key={itemIndex} className={rowClass}>
            <span className="w-5 text-sm text-slate-500" aria-hidden="true">
              {position + 1}.
            </span>
            <div className="flex-1">
              <Markdown md={question.items[itemIndex] ?? ''} />
            </div>
            <Button
              size="sm"
              disabled={disabled || position === 0}
              aria-label={`Move item ${position + 1} up`}
              onClick={() => move(position, position - 1)}
            >
              ↑
            </Button>
            <Button
              size="sm"
              disabled={disabled || position === arrangement.length - 1}
              aria-label={`Move item ${position + 1} down`}
              onClick={() => move(position, position + 1)}
            >
              ↓
            </Button>
          </li>
        ))}
      </ol>
      <Button type="submit" variant="primary" disabled={disabled}>
        Check <span className="text-xs opacity-80">(Enter)</span>
      </Button>
    </form>
  );
}

function MatchPanel({ question, disabled, onAnswer }: PanelProps<'match_pairs'>) {
  const [chosen, setChosen] = useState<(number | null)[]>(() => question.lefts.map(() => null));
  const submit = () => {
    if (!disabled) onAnswer({ kind: 'match_pairs', chosen });
  };
  useCheckOnEnter(submit);
  return (
    <form
      data-question-kind="match_pairs"
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className={panelClass}>
        <Markdown md={question.prompt} />
      </div>
      <ul className="grid gap-2" aria-label="Pairs to match">
        {question.lefts.map((left, i) => (
          <li key={i} className={rowClass}>
            <div id={`match-left-${i}`} className="flex-1">
              <Markdown md={left} />
            </div>
            <select
              aria-labelledby={`match-left-${i}`}
              disabled={disabled}
              value={chosen[i] ?? ''}
              onChange={(e) =>
                setChosen((c) =>
                  c.map((v, j) =>
                    j === i ? (e.target.value === '' ? null : Number(e.target.value)) : v,
                  ),
                )
              }
              className="max-w-[50%] rounded-md border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-600 dark:bg-slate-800"
            >
              <option value="">Choose…</option>
              {question.rights.map((right, r) => (
                <option key={r} value={r}>
                  {right}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      <Button type="submit" variant="primary" disabled={disabled}>
        Check <span className="text-xs opacity-80">(Enter)</span>
      </Button>
    </form>
  );
}

function FlashcardPanel({
  question,
  item,
  scheduler,
  now,
  disabled,
  onAnswer,
}: {
  question: Extract<Question, { kind: 'flashcard' }>;
  item: QueueItem;
  scheduler: CardScheduler;
  now: () => number;
  disabled: boolean;
  onAnswer: (r: AnswerResult) => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const previews = useMemo(() => {
    const t = now();
    const p = previewIntervals(scheduler, item.schedule, t, item.card.id);
    return Object.fromEntries(
      RATINGS.map(({ value }) => [value, formatInterval(p[value].due - t)]),
    ) as Record<RatingValue, string>;
  }, [scheduler, item, now]);

  const flip = () => setFlipped(true);
  const rate = (rating: RatingValue) => {
    if (!disabled && flipped) onAnswer({ kind: 'flashcard', rating });
  };

  useWindowKeydown((e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTextEntry(e.target)) return;
    if (!flipped && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      flip();
    } else if (flipped && /^[1-4]$/.test(e.key)) {
      rate(Number(e.key) as RatingValue);
    }
  });

  return (
    <div data-question-kind="flashcard" className="space-y-4">
      <div className="rounded-lg bg-white p-4 dark:bg-slate-900">
        <Markdown md={question.front} />
      </div>
      {flipped ? (
        <>
          <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950">
            {question.back.trim() ? (
              <Markdown md={question.back} />
            ) : (
              <span className="text-slate-500">(no answer on this card)</span>
            )}
          </div>
          <div
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            role="group"
            aria-label="How well did you remember?"
          >
            {RATINGS.map(({ value, label }) => (
              <Button
                key={value}
                disabled={disabled}
                onClick={() => rate(value)}
                className="flex-col !py-2"
              >
                <span>
                  <kbd className="mr-1 rounded border border-slate-400 px-1 text-xs">{value}</kbd>
                  {label}
                </span>
                <span className="text-xs opacity-70">{previews[value]}</span>
              </Button>
            ))}
          </div>
        </>
      ) : (
        <Button variant="primary" onClick={flip}>
          Show answer <span className="text-xs opacity-80">(Space)</span>
        </Button>
      )}
    </div>
  );
}
