import { cardFace, stripHighlights } from '@daz-gizmo/core';
import { memo } from 'react';
import { Badge } from '../../components/Field.tsx';
import { Button } from '../../components/Button.tsx';
import type { CardRow, ScheduleRow } from '../../db/types.ts';
import { formatInterval } from '../../lib/format.ts';
import { TYPE_LABELS } from './CardEditor.tsx';
import { flatten, HighlightedSnippet } from './HighlightedSnippet.tsx';

function scheduleBadge(schedule: ScheduleRow | undefined, now: number) {
  if (!schedule || schedule.state === 0) return <Badge tone="new">New</Badge>;
  if (schedule.due <= now) return <Badge tone="due">Due</Badge>;
  return <Badge>Due in {formatInterval(schedule.due - now)}</Badge>;
}

export interface CardListItemProps {
  card: CardRow;
  schedule: ScheduleRow | undefined;
  now: number;
  focused?: boolean;
  onOpen: (card: CardRow) => void;
  onToggleStar: (card: CardRow) => void;
  onMove: (card: CardRow) => void;
  onDelete: (card: CardRow) => void;
}

export const CardListItem = memo(function CardListItem({
  card,
  schedule,
  now,
  focused,
  onOpen,
  onToggleStar,
  onMove,
  onDelete,
}: CardListItemProps) {
  const face = cardFace(card);
  const editable = card.type === 'qa' || card.type === 'fill_blanks';
  const label = flatten(stripHighlights(face.front)).slice(0, 40) || 'card';
  return (
    <li
      id={`card-${card.id}`}
      data-testid="card-row"
      className={`flex gap-3 rounded-lg border bg-white p-3 dark:bg-slate-900 ${
        focused
          ? 'border-indigo-500 ring-2 ring-indigo-400'
          : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      <button
        type="button"
        aria-pressed={card.starred}
        aria-label={card.starred ? `Unstar card: ${label}` : `Star card: ${label}`}
        className="h-fit rounded p-1 text-lg leading-none text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        onClick={() => onToggleStar(card)}
      >
        {card.starred ? '★' : '☆'}
      </button>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <Badge>{TYPE_LABELS[card.type]}</Badge>
          {scheduleBadge(schedule, now)}
        </div>
        <p className="text-sm font-medium">
          <HighlightedSnippet md={face.front} />
        </p>
        {face.back && (
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            <HighlightedSnippet md={face.back} />
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-start justify-end gap-1">
        <Button size="sm" variant="ghost" onClick={() => onOpen(card)}>
          {editable ? 'Edit' : 'View'}
          <span className="sr-only"> card: {label}</span>
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onMove(card)}>
          Move<span className="sr-only"> card: {label}</span>
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onDelete(card)}>
          Delete<span className="sr-only"> card: {label}</span>
        </Button>
      </div>
    </li>
  );
});
