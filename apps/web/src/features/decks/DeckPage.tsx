import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button, buttonClass } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { ConfirmDialog, Dialog } from '../../components/Dialog.tsx';
import { inputClass, SelectField } from '../../components/Field.tsx';
import { useToast } from '../../components/Toast.tsx';
import { deleteCard, listDeckCards, moveCard, setStarred } from '../../db/repositories/cards.ts';
import { countsPerDeck } from '../../db/repositories/counts.ts';
import { listDecks } from '../../db/repositories/decks.ts';
import { listFolders } from '../../db/repositories/folders.ts';
import { getSchedules } from '../../db/repositories/schedule.ts';
import type { CardRow } from '../../db/types.ts';
import { useDebounced, useTick } from '../../lib/hooks.ts';
import { typeLabel, isEditable, CardEditor } from '../cards/CardEditor.tsx';
import { CardListItem } from '../cards/CardListItem.tsx';
import { CardHistoryDialog } from '../history/CardHistory.tsx';
import { matchingCardIds, folderKey } from '../search/searchIndex.ts';
import { searchPath } from '../search/searchQuery.ts';
import { useSearchIndex } from '../search/useSearchIndex.ts';
import { DeckActions } from './DeckActions.tsx';
import { ExportButton } from '../importExport/ExportDialog.tsx';
import { DeckTrail, StudyDeckButton } from './DeckNavigation.tsx';
import { buildDeckTree, folderTrail } from './tree.ts';

const PAGE_SIZE = 50;

type Dialogs =
  | { kind: 'edit'; card?: CardRow }
  | { kind: 'move'; card: CardRow }
  | { kind: 'delete'; card: CardRow }
  | { kind: 'history'; card: CardRow }
  | null;

export function DeckPage() {
  const { t } = useTranslation(['decks', 'history']);
  const { deckId = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const db = useDb();
  const toast = useToast();
  const tick = useTick(60_000);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [matches, setMatches] = useState<Set<string> | null>(null);
  const debounced = useDebounced(query, 200);
  const focusedId = params.get('card');

  const deck = useLiveQuery(async () => (await db.decks.get(deckId)) ?? null, [db, deckId]);
  const cards = useLiveQuery(() => listDeckCards(db, deckId), [db, deckId]);
  const schedules = useLiveQuery(
    async () =>
      cards
        ? getSchedules(
            db,
            cards.map((c) => c.id),
          )
        : undefined,
    [db, cards],
  );
  const counts = useLiveQuery(
    async () => (await countsPerDeck(db, Date.now())).get(deckId),
    [db, deckId, tick],
  );
  const folders = useLiveQuery(async () => buildDeckTree(await listFolders(db), []).folders, [db]);
  const otherDecks = useLiveQuery(
    async () => (await listDecks(db)).filter((d) => d.id !== deckId),
    [db, deckId],
  );

  // The index is only watched and built while there is something to filter by.
  const index = useSearchIndex(debounced.trim() !== '');
  useEffect(() => {
    const q = debounced.trim();
    if (!q) {
      setMatches(null);
      return;
    }
    if (index) setMatches(matchingCardIds(index, q, deckId));
  }, [index, debounced, deckId]);

  const filtered = useMemo(
    () => (cards && matches ? cards.filter((c) => matches.has(c.id)) : cards),
    [cards, matches],
  );

  // Arriving from a search result: make sure the card is on the rendered page, then scroll to it.
  useEffect(() => {
    if (!focusedId || !filtered) return;
    const index = filtered.findIndex((c) => c.id === focusedId);
    if (index >= 0) setVisible((v) => Math.max(v, index + 1));
  }, [focusedId, filtered]);
  const focusedVisible =
    focusedId !== null && filtered?.slice(0, visible).some((c) => c.id === focusedId);
  useEffect(() => {
    if (focusedVisible)
      document.getElementById(`card-${focusedId}`)?.scrollIntoView?.({ block: 'center' });
  }, [focusedVisible, focusedId]);

  // Refreshed when the cards change or the clock ticks, so "Due" badges stay current.
  const now = useMemo(() => Date.now(), [cards, tick]);
  const toggleStar = useCallback(
    (card: CardRow) => void setStarred(db, card.id, !card.starred),
    [db],
  );
  const open = useCallback((card: CardRow) => setDialog({ kind: 'edit', card }), []);
  const askMove = useCallback((card: CardRow) => setDialog({ kind: 'move', card }), []);
  const askDelete = useCallback((card: CardRow) => setDialog({ kind: 'delete', card }), []);
  const showHistory = useCallback((card: CardRow) => setDialog({ kind: 'history', card }), []);

  if (deck === undefined || cards === undefined) return <p aria-busy="true">{t('deck.loading')}</p>;
  if (deck === null) {
    return (
      <div>
        <h1 className="text-xl font-semibold">{t('deck.notFound.title')}</h1>
        <p className="mt-2">
          <Trans
            t={t}
            i18nKey="deck.notFound.body"
            components={{ back: <Link className="underline" to="/" /> }}
          />
        </p>
      </div>
    );
  }

  const shown = filtered?.slice(0, visible) ?? [];
  const hiddenCount = (filtered?.length ?? 0) - shown.length;
  // The deck holding this one (for a Gizmo deck's own cards, the deck they belong to): the wider place to search.
  const parent = deck.folderId ? folders?.get(deck.folderId)?.folder : undefined;

  return (
    <div>
      <DeckTrail trail={folders ? folderTrail(folders, deck.folderId) : []} />
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{deck.title}</h1>
          {deck.description && (
            <p className="mt-1 text-slate-600 dark:text-slate-400">{deck.description}</p>
          )}
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {[
              t('cardCount', { count: cards.length }),
              ...(counts
                ? [t('badge.due', { count: counts.due }), t('badge.new', { count: counts.unseen })]
                : []),
              ...(deck.archivedAt !== undefined ? [t('status.archived')] : []),
            ].join(' · ')}
          </p>
          <div className="mt-2 -ml-2 flex flex-wrap items-center gap-1">
            <DeckActions
              deck={deck}
              cardCount={cards.length}
              onDeleted={() =>
                void navigate(
                  deck.folderId && folders?.has(deck.folderId)
                    ? `/folders/${deck.folderId}`
                    : '/decks',
                )
              }
            />
            {cards.length > 0 && (
              <Link
                to={`/history/trouble?deck=${encodeURIComponent(deck.id)}`}
                className={buttonClass('ghost', 'sm')}
              >
                {t('history:trouble.fromDeck')}
              </Link>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setDialog({ kind: 'edit' })}>{t('deck.addCard')}</Button>
          <ExportButton scope={{ kind: 'deck', id: deck.id }} />
          <StudyDeckButton to={`/study/${deck.id}`} cards={cards.length} />
        </div>
      </header>

      <div className="mb-3">
        <label htmlFor="deck-search" className="sr-only">
          {t('deck.searchLabel')}
        </label>
        <input
          id="deck-search"
          type="search"
          className={inputClass}
          placeholder={t('deck.searchPlaceholder')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisible(PAGE_SIZE);
          }}
        />
      </div>

      {debounced.trim() !== '' && (
        <p className="mb-3 flex flex-wrap items-center gap-x-4 text-sm">
          {parent && (
            <Link
              className="inline-flex items-center underline pointer-coarse:min-h-11"
              to={searchPath(debounced, folderKey(parent.id))}
            >
              {t('deck.searchWithin', { deck: parent.name })}
            </Link>
          )}
          <Link
            className="inline-flex items-center underline pointer-coarse:min-h-11"
            to={searchPath(debounced)}
          >
            {t('deck.searchEverywhere')}
          </Link>
        </p>
      )}

      {cards.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
          {t('deck.noCards')}
        </p>
      ) : shown.length === 0 ? (
        <p>{t('deck.noMatches', { query: debounced })}</p>
      ) : (
        <>
          <p className="sr-only" role="status">
            {t('deck.showing', { shown: shown.length, count: filtered?.length ?? 0 })}
          </p>
          <ul className="space-y-2">
            {shown.map((card) => (
              <CardListItem
                key={card.id}
                card={card}
                schedule={schedules?.get(card.id)}
                now={now}
                focused={card.id === focusedId}
                onOpen={open}
                onToggleStar={toggleStar}
                onMove={askMove}
                onDelete={askDelete}
                onHistory={showHistory}
              />
            ))}
          </ul>
          {hiddenCount > 0 && (
            <div className="mt-3 text-center">
              <Button onClick={() => setVisible((v) => v + PAGE_SIZE * 2)}>
                {t('deck.showMore', { remaining: hiddenCount })}
              </Button>
            </div>
          )}
        </>
      )}

      {dialog?.kind === 'edit' && (
        <Dialog
          wide
          title={
            dialog.card
              ? t(isEditable(dialog.card) ? 'deck.dialogEdit' : 'deck.dialogView', {
                  type: typeLabel(dialog.card.type),
                })
              : t('deck.dialogAdd')
          }
          onClose={() => setDialog(null)}
        >
          <CardEditor deckId={deckId} card={dialog.card} onClose={() => setDialog(null)} />
        </Dialog>
      )}
      {dialog?.kind === 'history' && (
        <CardHistoryDialog cardId={dialog.card.id} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'move' && (
        <MoveCardDialog
          decks={otherDecks ?? []}
          onClose={() => setDialog(null)}
          onMove={async (target) => {
            await moveCard(db, dialog.card.id, target);
            setDialog(null);
            toast(t('deck.toast.moved'), 'success');
          }}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title={t('deck.deleteCard.title')}
          danger
          confirmLabel={t('deck.deleteCard.confirm')}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await deleteCard(db, dialog.card.id);
            setDialog(null);
            toast(t('deck.toast.deleted'), 'success');
          }}
        >
          <p>{t('deck.deleteCard.body')}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function MoveCardDialog({
  decks,
  onMove,
  onClose,
}: {
  decks: { id: string; title: string }[];
  onMove: (deckId: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation('decks');
  const [target, setTarget] = useState(decks[0]?.id ?? '');
  return (
    <Dialog
      title={t('deck.move.title')}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t('deck.move.cancel')}</Button>
          <Button variant="primary" disabled={!target} onClick={() => void onMove(target)}>
            {t('deck.move.move')}
          </Button>
        </>
      }
    >
      {decks.length === 0 ? (
        <p className="text-sm">{t('deck.move.noOther')}</p>
      ) : (
        <SelectField
          label={t('deck.move.label')}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          data-autofocus
        >
          {decks.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
        </SelectField>
      )}
    </Dialog>
  );
}
