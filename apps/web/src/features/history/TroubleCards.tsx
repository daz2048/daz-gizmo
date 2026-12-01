import { cardFace } from '@julia-studyfox/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { Badge } from '../../components/Field.tsx';
import { listReviewLogsSince } from '../../db/repositories/schedule.ts';
import { formatDate } from '../../lib/format.ts';
import { addDays, dayKey, startOfDay } from '../../lib/time.ts';
import { HighlightedSnippet } from '../cards/HighlightedSnippet.tsx';
import { CardHistoryDialog } from './CardHistory.tsx';
import { cardLabel, deckFilterIds, type DeckDirectory } from './format.ts';
import { DeckPicker } from './DeckPicker.tsx';
import { useRestudy } from './restudy.ts';
import { TROUBLE_WINDOW_DAYS, troubleCards } from './trouble.ts';

/** The cards missed most lately, with one button to study them all. */
export function TroubleCards({ decks }: { decks: DeckDirectory }) {
  const { t } = useTranslation('history');
  const db = useDb();
  const restudy = useRestudy();
  const [params] = useSearchParams();
  const deck = params.get('deck');
  const [historyOf, setHistoryOf] = useState<string | null>(null);
  const today = dayKey(Date.now());

  const data = useLiveQuery(async () => {
    const ids = deckFilterIds(decks.tree, deck);
    const logs = (
      await listReviewLogsSince(db, startOfDay(addDays(today, -(TROUBLE_WINDOW_DAYS - 1))))
    ).filter((l) => !ids || ids.has(l.deckId));
    const cardIds = [...new Set(logs.map((l) => l.cardId))];
    const cards = new Map(
      (await db.cards.bulkGet(cardIds)).filter((c) => c !== undefined).map((c) => [c.id, c]),
    );
    return { list: troubleCards(logs, (id) => cards.has(id)), cards };
  }, [db, decks, deck, today]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <DeckPicker decks={decks} />
        {data && data.list.length > 0 && (
          <Button
            variant="primary"
            onClick={() =>
              restudy(
                data.list.map((c) => c.cardId),
                t('trouble.studyTitle'),
              )
            }
          >
            {t('trouble.study', { count: data.list.length })}
          </Button>
        )}
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {t('trouble.intro', { count: TROUBLE_WINDOW_DAYS })}
      </p>
      {!data ? (
        <p aria-busy="true">{t('timeline.loading')}</p>
      ) : data.list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
          {t('trouble.empty')}
        </p>
      ) : (
        <ol className="space-y-2" data-testid="trouble-cards">
          {data.list.map((item) => {
            const card = data.cards.get(item.cardId);
            if (!card) return null;
            const front = cardFace(card).front;
            const marks = item.recent
              .map((ok) => (ok ? t('trouble.recentRight') : t('trouble.recentWrong')))
              .join(', ');
            return (
              <li
                key={item.cardId}
                data-testid="trouble-card"
                className="flex flex-wrap items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    <HighlightedSnippet md={front} max={120} />
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
                    <Badge>{decks.title(item.deckId)}</Badge>
                    <Badge tone="warn">
                      {t('trouble.missed', { wrong: item.wrong, answers: item.answers })}
                    </Badge>
                    {item.lapses > 0 && <span>{t('trouble.lapses', { count: item.lapses })}</span>}
                    <span>{t('trouble.lastSeen', { date: formatDate(item.lastSeen) })}</span>
                  </div>
                  <p
                    className="mt-2 flex gap-1"
                    role="img"
                    aria-label={t('trouble.recent', { marks })}
                  >
                    {item.recent.map((ok, i) => (
                      <span
                        key={i}
                        className={`size-2.5 rounded-full ${ok ? 'bg-emerald-500' : 'bg-red-500'}`}
                      />
                    ))}
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setHistoryOf(item.cardId)}>
                  {t('detail.cardHistory')}
                  <span className="sr-only">
                    {' '}
                    {t('detail.cardSuffix', { label: cardLabel(front) })}
                  </span>
                </Button>
              </li>
            );
          })}
        </ol>
      )}
      {historyOf && <CardHistoryDialog cardId={historyOf} onClose={() => setHistoryOf(null)} />}
    </div>
  );
}
