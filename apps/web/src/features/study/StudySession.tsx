import { buildQuestion, type CardScheduler, type Question, type Rng } from '@daz-gizmo/core';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { Markdown } from '../../components/Markdown.tsx';
import { useToast } from '../../components/Toast.tsx';
import { formatDateTime, formatInterval } from '../../lib/format.ts';
import { isTextEntry, useWindowKeydown } from '../../lib/hooks.ts';
import type { StudySettings } from '../settings/studySettings.ts';
import { applyAnswer, commitAnswer, undoAnswer, type AppliedAnswer } from './answer.ts';
import { QuestionPanel, judge, type AnswerResult, type Verdict } from './QuestionPanel.tsx';
import type { QueueItem, StudyQueue } from './queue.ts';
import {
  currentItem,
  isFinished,
  recordAnswer,
  remaining,
  startSession,
  summarise,
  undoLast,
  type SessionState,
} from './session.ts';

export interface StudySessionProps {
  queue: Pick<StudyQueue, 'items' | 'dueCount' | 'newCount' | 'poolFor'>;
  settings: StudySettings;
  scheduler: CardScheduler;
  title: string;
  now?: () => number;
  rng?: Rng;
  onExit: () => void;
  onRestart?: () => void;
}

interface Feedback {
  question: Exclude<Question, { kind: 'flashcard' }>;
  typed: string[] | undefined;
  chosen: number | undefined;
  verdict: Verdict;
  nextDue: number;
}

interface View {
  session: SessionState;
  question: Question | null;
  feedback: Feedback | null;
  ended: boolean;
}

export function StudySession({
  queue,
  settings,
  scheduler,
  title,
  now = Date.now,
  rng,
  onExit,
  onRestart,
}: StudySessionProps) {
  const db = useDb();
  const toast = useToast();
  const shownAt = useRef(0);
  const [busy, setBusy] = useState(false);

  const makeQuestion = (item: QueueItem | undefined): Question | null => {
    if (!item) return null;
    shownAt.current = now();
    return buildQuestion({
      card: item.card,
      mode: settings.questionMode,
      ...(item.schedule
        ? { schedule: { reps: item.schedule.reps, stability: item.schedule.stability } }
        : {}),
      distractorPool: queue.poolFor(item.card.deckId),
      ...(rng ? { rng } : {}),
    });
  };

  const [view, setView] = useState<View>(() => {
    const session = startSession(queue.items);
    return { session, question: makeQuestion(currentItem(session)), feedback: null, ended: false };
  });

  const item = currentItem(view.session);
  const finished = view.ended || (isFinished(view.session) && view.feedback === null);

  const handleAnswer = async (result: AnswerResult) => {
    if (busy || !item || !view.question) return;
    setBusy(true);
    try {
      const verdict = judge(view.question, result);
      const at = now();
      const applied: AppliedAnswer = applyAnswer(scheduler, {
        card: item.card,
        schedule: item.schedule,
        rating: verdict.rating,
        questionKind: view.question.kind,
        correct: verdict.correct,
        durationMs: at - shownAt.current,
        now: at,
      });
      await commitAnswer(db, applied);
      const session = recordAnswer(view.session, applied);
      const answered = view.question;
      setView({
        session,
        question: makeQuestion(currentItem(session)),
        feedback:
          answered.kind === 'flashcard'
            ? null
            : {
                question: answered,
                typed: result.kind === 'typing' ? result.typed : undefined,
                chosen: result.kind === 'multiple_choice' ? result.chosen : undefined,
                verdict,
                nextDue: applied.schedule.due,
              },
        ended: false,
      });
    } catch (e) {
      toast(`Could not save your answer: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    if (busy) return;
    const undone = undoLast(view.session);
    if (!undone) return;
    setBusy(true);
    try {
      await undoAnswer(db, undone.undone);
      setView({
        session: undone.state,
        question: makeQuestion(currentItem(undone.state)),
        feedback: null,
        ended: false,
      });
      toast('Undid your last answer', 'info');
    } catch (e) {
      toast(`Could not undo: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const proceed = () => setView((v) => ({ ...v, feedback: null }));

  useWindowKeydown((e) => {
    if (finished) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
      if (isTextEntry(e.target) && e.target.value !== '') return;
      e.preventDefault();
      void handleUndo();
    } else if (view.feedback && !e.ctrlKey && !e.metaKey && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      proceed();
    }
  });

  if (finished) {
    return (
      <Summary
        session={view.session}
        title={title}
        now={now()}
        onExit={onExit}
        onRestart={onRestart}
        onUndo={
          view.session.answers.length > 0 && !view.ended ? () => void handleUndo() : undefined
        }
      />
    );
  }

  const total = view.session.queue.length;
  const done = view.session.index;
  return (
    <div className="mx-auto max-w-2xl">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400" data-testid="study-progress">
            {done} of {total} · {remaining(view.session)} left ({queue.dueCount} due,{' '}
            {queue.newCount} new)
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={() => void handleUndo()}
            disabled={busy || view.session.answers.length === 0}
            title="Ctrl/Cmd+Z"
          >
            Undo
          </Button>
          <Button size="sm" onClick={() => setView((v) => ({ ...v, ended: true }))}>
            End session
          </Button>
        </div>
      </header>
      <div
        role="progressbar"
        aria-label="Session progress"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="mb-4 h-1.5 overflow-hidden rounded bg-slate-200 dark:bg-slate-800"
      >
        <div
          className="h-full bg-indigo-500 transition-all"
          style={{ width: `${(done / Math.max(1, total)) * 100}%` }}
        />
      </div>

      {view.feedback ? (
        <FeedbackPanel feedback={view.feedback} now={now()} onContinue={proceed} />
      ) : (
        item &&
        view.question && (
          <QuestionPanel
            key={`${view.session.index}:${view.session.answers.length}`}
            question={view.question}
            item={item}
            scheduler={scheduler}
            now={now}
            disabled={busy}
            onAnswer={(r) => void handleAnswer(r)}
          />
        )
      )}
    </div>
  );
}

function FeedbackPanel({
  feedback,
  now,
  onContinue,
}: {
  feedback: Feedback;
  now: number;
  onContinue: () => void;
}) {
  const { verdict, question } = feedback;
  const continueButton = useRef<HTMLButtonElement>(null);
  // Moves focus onto the result so screen readers announce it; Enter/Space still work from anywhere.
  useEffect(() => continueButton.current?.focus(), []);
  const tone = verdict.correct
    ? 'border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-100'
    : 'border-red-400 bg-red-50 text-red-900 dark:border-red-700 dark:bg-red-950 dark:text-red-100';
  const heading = verdict.correct
    ? verdict.exact === false
      ? 'Correct (typo accepted)'
      : 'Correct'
    : 'Incorrect';
  return (
    <div data-testid="feedback" className="space-y-4">
      <div role="status" className={`rounded-lg border p-3 ${tone}`}>
        <p className="font-semibold">
          <span aria-hidden="true">{verdict.correct ? '✓ ' : '✗ '}</span>
          {heading}
        </p>
        {question.kind === 'typing' && (
          <ul className="mt-1 space-y-0.5 text-sm">
            {question.answers.map((expected, i) => (
              <li key={i}>
                {question.answers.length > 1 && <span>Blank {i + 1}: </span>}
                {verdict.perBlank?.[i]?.correct ? 'you typed ' : 'expected '}
                <strong>{expected}</strong>
                {!verdict.perBlank?.[i]?.correct && feedback.typed?.[i]
                  ? ` (you typed “${feedback.typed[i]}”)`
                  : ''}
              </li>
            ))}
          </ul>
        )}
        {question.kind === 'multiple_choice' && !verdict.correct && (
          <p className="mt-1 text-sm">
            Correct answer: <strong>{question.options[question.correctIndex]}</strong>
          </p>
        )}
      </div>
      <div className="rounded-lg bg-white p-4 dark:bg-slate-900">
        <Markdown md={question.reveal} />
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Next review in {formatInterval(Math.max(0, feedback.nextDue - now))}
        </p>
        <Button ref={continueButton} variant="primary" onClick={onContinue}>
          Continue <span className="text-xs opacity-80">(Enter)</span>
        </Button>
      </div>
    </div>
  );
}

function Summary({
  session,
  title,
  now,
  onExit,
  onRestart,
  onUndo,
}: {
  session: SessionState;
  title: string;
  now: number;
  onExit: () => void;
  onRestart: (() => void) | undefined;
  onUndo: (() => void) | undefined;
}) {
  const s = summarise(session);
  return (
    <div className="mx-auto max-w-xl text-center" data-testid="session-summary">
      <h1 className="mb-1 text-2xl font-semibold">
        {s.answered === 0 ? 'Session ended' : 'Session complete'}
      </h1>
      <p className="mb-6 text-slate-600 dark:text-slate-400">{title}</p>
      <dl className="mb-6 grid grid-cols-3 gap-3">
        <Stat label="Answered" value={String(s.answered)} />
        <Stat
          label="Accuracy"
          value={s.accuracy === null ? '–' : `${Math.round(s.accuracy * 100)}%`}
        />
        <Stat label="Cards" value={String(s.uniqueCards)} />
      </dl>
      <p className="mb-6 text-sm">
        {s.nextDue === null
          ? 'Nothing was reviewed.'
          : s.nextDue <= now
            ? 'Your next review is already due.'
            : `Next review: ${formatDateTime(s.nextDue)} (in ${formatInterval(s.nextDue - now)})`}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="primary" onClick={onExit}>
          Back to decks
        </Button>
        {onRestart && <Button onClick={onRestart}>Study more</Button>}
        {onUndo && <Button onClick={onUndo}>Undo last answer</Button>}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-2xl font-semibold">{value}</dd>
    </div>
  );
}
