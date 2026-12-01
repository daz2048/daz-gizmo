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
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button.tsx';
import { Markdown } from '../../components/Markdown.tsx';
import { formatInterval } from '../../lib/format.ts';
import { isTextEntry, useWindowKeydown } from '../../lib/hooks.ts';
import { actionBar, keyHint } from './actionBar.ts';
import type { QueueItem } from './queue.ts';
import { previewIntervals } from './answer.ts';
import { eliminatedOptions, typingHint } from './hints.ts';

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

const RATINGS = [
  { value: 1, label: 'ratings.again' },
  { value: 2, label: 'ratings.hard' },
  { value: 3, label: 'ratings.good' },
  { value: 4, label: 'ratings.easy' },
] as const satisfies readonly { value: RatingValue; label: string }[];

interface QuestionPanelProps {
  question: Question;
  item: QueueItem;
  scheduler: CardScheduler;
  now: () => number;
  disabled: boolean;
  onAnswer: (result: AnswerResult) => void;
  /** Hints used on this question so far. */
  hints?: number;
}

/** One question: local input state lives here, so the parent keys it to reset between cards. */
export function QuestionPanel({
  question,
  item,
  scheduler,
  now,
  disabled,
  onAnswer,
  hints = 0,
}: QuestionPanelProps) {
  const props = { disabled, onAnswer, hints };
  if (question.kind === 'typing') return <TypingPanel question={question} {...props} />;
  if (question.kind === 'multiple_choice') return <ChoicePanel question={question} {...props} />;
  if (question.kind === 'true_false') return <TrueFalsePanel question={question} {...props} />;
  if (question.kind === 'multi_select') return <MultiSelectPanel question={question} {...props} />;
  if (question.kind === 'order_items') return <OrderPanel question={question} {...props} />;
  if (question.kind === 'match_pairs') return <MatchPanel question={question} {...props} />;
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

function TypingPanel({ question, disabled, onAnswer, hints }: PanelProps<'typing'>) {
  const { t } = useTranslation('study');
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
              {question.answers.length === 1
                ? t('question.fillInTheBlank')
                : t('question.blank', { number: i + 1 })}
            </label>
            <input
              id={`blank-${i}`}
              autoFocus={i === 0}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              enterKeyHint={i === question.answers.length - 1 ? 'go' : 'next'}
              spellCheck={false}
              value={typed[i] ?? ''}
              onChange={(e) => setTyped((t) => t.map((v, j) => (j === i ? e.target.value : v)))}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 pointer-coarse:py-3 dark:border-slate-600 dark:bg-slate-800"
            />
            {hints > 0 && [...(question.answers[i] ?? '')].length > 1 && (
              <p className={hintClass} data-testid="typing-hint">
                {t('hint.startsWith', {
                  text: typingHint(
                    question.answers[i] ?? '',
                    Math.min(hints, [...(question.answers[i] ?? '')].length - 1),
                  ),
                })}
              </p>
            )}
          </div>
        ))}
      </div>
      <div className={`flex gap-2 ${actionBar}`}>
        <Button type="submit" variant="primary" disabled={disabled}>
          {t('question.check')} <span className={keyHint}>(Enter)</span>
        </Button>
        <Button disabled={disabled} onClick={() => submit(question.answers.map(() => ''))}>
          {t('question.dontKnow')}
        </Button>
      </div>
    </form>
  );
}

function ChoicePanel({ question, disabled, onAnswer, hints }: PanelProps<'multiple_choice'>) {
  const { t } = useTranslation('study');
  const ruledOut = eliminatedOptions(question, hints);
  const choose = (chosen: number) => {
    if (!disabled && chosen >= 0 && chosen < question.options.length && !ruledOut.has(chosen))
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
      <ul className="grid gap-2" aria-label={t('question.answerOptions')}>
        {question.options.map((option, i) => (
          <li key={i}>
            <button
              type="button"
              disabled={disabled || ruledOut.has(i)}
              onClick={() => choose(i)}
              className="flex w-full items-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-3 text-left hover:border-indigo-500 hover:bg-indigo-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:hover:bg-slate-800"
            >
              <kbd className="rounded border border-slate-300 px-1.5 text-xs pointer-coarse:hidden dark:border-slate-600">
                {i + 1}
              </kbd>
              <span className={ruledOut.has(i) ? 'line-through' : undefined}>{option}</span>
              {ruledOut.has(i) && <span className="sr-only">{t('hint.ruledOut')}</span>}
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
  hints: number;
};

const hintClass = 'mt-1 text-sm font-medium text-indigo-700 dark:text-indigo-300';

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
  const { t } = useTranslation('study');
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
        <p className="mb-2 text-sm text-slate-600 dark:text-slate-400">
          {t('question.trueOrFalse')}
        </p>
        <Markdown md={question.statement} />
      </div>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label={t('question.yourAnswer')}>
        {[true, false].map((value) => (
          <Button key={String(value)} disabled={disabled} onClick={() => answer(value)}>
            <kbd className="rounded border border-slate-400 px-1 text-xs pointer-coarse:hidden">
              {value ? 'T' : 'F'}
            </kbd>
            {value ? t('question.true') : t('question.false')}
          </Button>
        ))}
      </div>
    </div>
  );
}

function MultiSelectPanel({ question, disabled, onAnswer, hints }: PanelProps<'multi_select'>) {
  const { t } = useTranslation('study');
  const [chosen, setChosen] = useState<number[]>([]);
  const ruledOut = eliminatedOptions(question, hints);
  const toggle = (i: number) => {
    if (ruledOut.has(i)) return;
    setChosen((c) => (c.includes(i) ? c.filter((x) => x !== i) : [...c, i]));
  };
  const picked = chosen.filter((i) => !ruledOut.has(i));
  const submit = (values: number[]) => {
    if (!disabled) onAnswer({ kind: 'multi_select', chosen: values });
  };
  useWindowKeydown((e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTextEntry(e.target)) return;
    if (/^[1-9]$/.test(e.key) && Number(e.key) <= question.options.length) {
      toggle(Number(e.key) - 1);
    }
  });
  useCheckOnEnter(() => picked.length > 0 && submit(picked));
  return (
    <form
      data-question-kind="multi_select"
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(picked);
      }}
    >
      <div className={panelClass}>
        <Markdown md={question.prompt} />
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{t('question.selectAll')}</p>
      </div>
      <ul className="grid gap-2" aria-label={t('question.answerOptions')}>
        {question.options.map((option, i) => (
          <li key={i}>
            <label className={`${rowClass} cursor-pointer hover:border-indigo-500`}>
              <input
                type="checkbox"
                checked={picked.includes(i)}
                disabled={disabled || ruledOut.has(i)}
                onChange={() => toggle(i)}
              />
              <kbd className="rounded border border-slate-300 px-1.5 text-xs pointer-coarse:hidden dark:border-slate-600">
                {i + 1}
              </kbd>
              <div className={ruledOut.has(i) ? 'line-through opacity-50' : undefined}>
                <Markdown md={option} />
              </div>
              {ruledOut.has(i) && <span className="sr-only">{t('hint.ruledOut')}</span>}
            </label>
          </li>
        ))}
      </ul>
      <div className={`flex gap-2 ${actionBar}`}>
        <Button type="submit" variant="primary" disabled={disabled || picked.length === 0}>
          {t('question.check')} <span className={keyHint}>(Enter)</span>
        </Button>
        <Button disabled={disabled} onClick={() => submit([])}>
          {t('question.dontKnow')}
        </Button>
      </div>
    </form>
  );
}

function OrderPanel({ question, disabled, onAnswer, hints }: PanelProps<'order_items'>) {
  const { t } = useTranslation('study');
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
          {t('question.putInOrder')}
        </p>
        {question.solution.slice(0, hints).map((item, k) => (
          <div key={k} className={`${hintClass} flex gap-1`} data-testid="order-hint">
            <span>{t('hint.position', { number: k + 1 })}</span>
            <Markdown md={item} />
          </div>
        ))}
      </div>
      <ol className="grid gap-2" aria-label={t('question.itemsInOrder')}>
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
              aria-label={t('question.moveUp', { number: position + 1 })}
              onClick={() => move(position, position - 1)}
            >
              ↑
            </Button>
            <Button
              size="sm"
              disabled={disabled || position === arrangement.length - 1}
              aria-label={t('question.moveDown', { number: position + 1 })}
              onClick={() => move(position, position + 1)}
            >
              ↓
            </Button>
          </li>
        ))}
      </ol>
      <div className={actionBar}>
        <Button type="submit" variant="primary" disabled={disabled}>
          {t('question.check')} <span className={keyHint}>(Enter)</span>
        </Button>
      </div>
    </form>
  );
}

function MatchPanel({ question, disabled, onAnswer, hints }: PanelProps<'match_pairs'>) {
  const { t } = useTranslation('study');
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
      <ul className="grid gap-2" aria-label={t('question.pairsToMatch')}>
        {question.lefts.map((left, i) => (
          <li key={i} className={rowClass}>
            <div id={`match-left-${i}`} className="flex-1">
              <Markdown md={left} />
              {i < hints && (
                <p className={hintClass} data-testid="match-hint">
                  {t('hint.matches', { right: question.solution[i] ?? '' })}
                </p>
              )}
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
              className="max-w-[50%] rounded-md border border-slate-300 bg-white px-2 py-1.5 pointer-coarse:py-3 dark:border-slate-600 dark:bg-slate-800"
            >
              <option value="">{t('question.choose')}</option>
              {question.rights.map((right, r) => (
                <option key={r} value={r}>
                  {right}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      <div className={actionBar}>
        <Button type="submit" variant="primary" disabled={disabled}>
          {t('question.check')} <span className={keyHint}>(Enter)</span>
        </Button>
      </div>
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
  const { t } = useTranslation('study');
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
              <span className="text-slate-500">{t('question.noAnswer')}</span>
            )}
          </div>
          <div
            className={`grid grid-cols-2 gap-2 sm:grid-cols-4 ${actionBar}`}
            role="group"
            aria-label={t('question.howWell')}
          >
            {RATINGS.map(({ value, label }) => (
              <Button
                key={value}
                disabled={disabled}
                onClick={() => rate(value)}
                className="flex-col !py-2"
              >
                <span>
                  <kbd className="mr-1 rounded border border-slate-400 px-1 text-xs pointer-coarse:hidden">
                    {value}
                  </kbd>
                  {t(label)}
                </span>
                <span className="text-xs opacity-70">{previews[value]}</span>
              </Button>
            ))}
          </div>
        </>
      ) : (
        <div className={actionBar}>
          <Button variant="primary" onClick={flip} className="max-md:w-full">
            {t('question.showAnswer')} <span className={keyHint}>(Space)</span>
          </Button>
        </div>
      )}
    </div>
  );
}
