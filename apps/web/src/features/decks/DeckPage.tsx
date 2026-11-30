import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Button, buttonClass } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { ConfirmDialog, Dialog } from '../../components/Dialog.tsx';
import { inputClass, SelectField } from '../../components/Field.tsx';
import { useToast } from '../../components/Toast.tsx';
import { deleteCard, listDeckCards, moveCard, setStarred } from '../../db/repositories/cards.ts';
import { countsPerDeck } from '../../db/repositories/counts.ts';
import { listDecks } from '../../db/repositories/decks.ts';
import { getSchedules } from '../../db/repositories/schedule.ts';
import type { CardRow } from '../../db/types.ts';
import { useDebounced, useTick } from '../../lib/hooks.ts';
import { pluralise } from '../../lib/format.ts';
import { CardEditor, isEditable, TYPE_LABELS } from '../cards/CardEditor.tsx';
import { CardListItem } from '../cards/CardListItem.tsx';
import { getSearchIndex, searchIndex } from '../search/searchIndex.ts';

const PAGE_SIZE = 50;

type Dialogs =
  | { kind: 'edit'; card?: CardRow }
  | { kind: 'move'; card: CardRow }
  | { kind: 'delete'; card: CardRow }
  | null;

export function DeckPage() {
  const { deckId = '' } = useParams();
  const [params] = useSearchParams();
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
  const otherDecks = useLiveQuery(
    async () => (await listDecks(db)).filter((d) => d.id !== deckId),
    [db, deckId],
  );

  useEffect(() => {
    const q = debounced.trim();
    if (!q) {
      setMatches(null);
      return;
    }
    let cancelled = false;
    void getSearchIndex(db).then((index) => {
      if (cancelled) return;
      const hits = searchIndex(index, q, { deckId, limit: 10_000 });
      setMatches(new Set(hits.flatMap((h) => (h.cardId ? [h.cardId] : []))));
    });
    return () => {
      cancelled = true;
    };
  }, [db, debounced, deckId, cards]);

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

  if (deck === undefined || cards === undefined) return <p aria-busy="true">Loading…</p>;
  if (deck === null) {
    return (
      <div>
        <h1 className="text-xl font-semibold">Deck not found</h1>
        <p className="mt-2">
          It may have been deleted.{' '}
          <Link className="underline" to="/">
            Back to decks
          </Link>
        </p>
      </div>
    );
  }

  const shown = filtered?.slice(0, visible) ?? [];
  const hiddenCount = (filtered?.length ?? 0) - shown.length;

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link className="underline" to="/">
          ← All decks
        </Link>
      </p>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{deck.title}</h1>
          {deck.description && (
            <p className="mt-1 text-slate-600 dark:text-slate-400">{deck.description}</p>
          )}
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {pluralise(cards.length, 'card')}
            {counts ? ` · ${counts.due} due · ${counts.unseen} new` : ''}
            {deck.archivedAt !== undefined ? ' · archived' : ''}
          </p>
        </div>
        <div className="flex gap-2">
          <Link to={`/study/${deck.id}`} className={buttonClass('primary')}>
            Study this deck
          </Link>
          <Button onClick={() => setDialog({ kind: 'edit' })}>Add card</Button>
        </div>
      </header>

      <div className="mb-3">
        <label htmlFor="deck-search" className="sr-only">
          Search in this deck
        </label>
        <input
          id="deck-search"
          type="search"
          className={inputClass}
          placeholder="Search in this deck"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisible(PAGE_SIZE);
          }}
        />
      </div>

      {cards.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
          This deck has no cards yet. Use “Add card” to write one.
        </p>
      ) : shown.length === 0 ? (
        <p>No cards match “{debounced}”.</p>
      ) : (
        <>
          <p className="sr-only" role="status">
            Showing {shown.length} of {filtered?.length} cards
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
              />
            ))}
          </ul>
          {hiddenCount > 0 && (
            <div className="mt-3 text-center">
              <Button onClick={() => setVisible((v) => v + PAGE_SIZE * 2)}>
                Show more ({hiddenCount} remaining)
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
              ? `${isEditable(dialog.card) ? 'Edit' : 'View'} card (${TYPE_LABELS[dialog.card.type]})`
              : 'Add card'
          }
          onClose={() => setDialog(null)}
        >
          <CardEditor deckId={deckId} card={dialog.card} onClose={() => setDialog(null)} />
        </Dialog>
      )}
      {dialog?.kind === 'move' && (
        <MoveCardDialog
          decks={otherDecks ?? []}
          onClose={() => setDialog(null)}
          onMove={async (target) => {
            await moveCard(db, dialog.card.id, target);
            setDialog(null);
            toast('Card moved', 'success');
          }}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title="Delete card?"
          danger
          confirmLabel="Delete card"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await deleteCard(db, dialog.card.id);
            setDialog(null);
            toast('Card deleted', 'success');
          }}
        >
          <p>
            This card will be deleted. Your review history stays, so your streak and stats keep
            those days, and importing a file that still has the card will not bring it back unless
            you choose to.
          </p>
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
  const [target, setTarget] = useState(decks[0]?.id ?? '');
  return (
    <Dialog
      title="Move card"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!target} onClick={() => void onMove(target)}>
            Move
          </Button>
        </>
      }
    >
      {decks.length === 0 ? (
        <p className="text-sm">There is no other deck to move this card to.</p>
      ) : (
        <SelectField
          label="Move to deck"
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
