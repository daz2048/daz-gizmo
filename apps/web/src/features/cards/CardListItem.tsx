import { cardFace, stripHighlights } from '@julia-studyfox/core';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/Field.tsx';
import { Button } from '../../components/Button.tsx';
import type { CardRow, ScheduleRow } from '../../db/types.ts';
import { formatInterval } from '../../lib/format.ts';
import { isEditable, typeLabel } from './CardEditor.tsx';
import { flatten, HighlightedSnippet } from './HighlightedSnippet.tsx';

function ScheduleBadge({ schedule, now }: { schedule: ScheduleRow | undefined; now: number }) {
  const { t } = useTranslation('cards');
  if (!schedule || schedule.state === 0) return <Badge tone="new">{t('list.new')}</Badge>;
  if (schedule.due <= now) return <Badge tone="due">{t('list.due')}</Badge>;
  return <Badge>{t('list.dueIn', { interval: formatInterval(schedule.due - now) })}</Badge>;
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
  /** Shows the card's review history; the button is hidden without it. */
  onHistory?: (card: CardRow) => void;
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
  onHistory,
}: CardListItemProps) {
  const { t } = useTranslation('cards');
  const face = cardFace(card);
  const editable = isEditable(card);
  const label = flatten(stripHighlights(face.front)).slice(0, 40) || t('list.fallbackLabel');
  return (
    <li
      id={`card-${card.id}`}
      data-testid="card-row"
      aria-current={focused ? 'true' : undefined}
      className={`flex flex-wrap gap-3 rounded-lg border bg-white p-3 sm:flex-nowrap dark:bg-slate-900 ${
        focused
          ? 'border-indigo-500 ring-2 ring-indigo-400'
          : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      <button
        type="button"
        aria-pressed={card.starred}
        aria-label={t(card.starred ? 'list.unstar' : 'list.star', { label })}
        className="h-fit rounded p-1 text-lg leading-none text-amber-500 hover:bg-slate-100 pointer-coarse:grid pointer-coarse:size-11 pointer-coarse:place-items-center dark:hover:bg-slate-800"
        onClick={() => onToggleStar(card)}
      >
        {card.starred ? '★' : '☆'}
      </button>
      <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-3.5rem)]">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <Badge>{typeLabel(card.type)}</Badge>
          <ScheduleBadge schedule={schedule} now={now} />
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
      <div className="flex flex-wrap items-start justify-end gap-1 max-sm:basis-full">
        <Button size="sm" variant="ghost" onClick={() => onOpen(card)}>
          {editable ? t('list.edit') : t('list.view')}
          <span className="sr-only"> {t('list.cardSuffix', { label })}</span>
        </Button>
        {onHistory && (
          <Button size="sm" variant="ghost" onClick={() => onHistory(card)}>
            {t('list.history')}
            <span className="sr-only"> {t('list.cardSuffix', { label })}</span>
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => onMove(card)}>
          {t('list.move')}
          <span className="sr-only"> {t('list.cardSuffix', { label })}</span>
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onDelete(card)}>
          {t('list.delete')}
          <span className="sr-only"> {t('list.cardSuffix', { label })}</span>
        </Button>
      </div>
    </li>
  );
});
