import { useLiveQuery } from 'dexie-react-hooks';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDb } from '../../components/DbContext.tsx';
import { inputClass } from '../../components/Field.tsx';
import { countsPerDeck } from '../../db/repositories/counts.ts';
import { listDecks } from '../../db/repositories/decks.ts';
import { listFolders } from '../../db/repositories/folders.ts';
import { useTick } from '../../lib/hooks.ts';
import { folderKey } from '../search/searchIndex.ts';
import { useSearchQuery } from '../search/searchQuery.ts';
import { SearchResults } from '../search/SearchResults.tsx';
import { useSearchIndex } from '../search/useSearchIndex.ts';
import { FolderActions } from './DeckActions.tsx';
import { DeckTrail, StudyDeckButton, SubdeckRow } from './DeckNavigation.tsx';
import { ExportButton } from '../importExport/ExportDialog.tsx';
import { buildDeckTree, countsUnder, folderTrail, studyPath } from './tree.ts';

/** A deck that has subdecks: its subdecks in Gizmo's order, then its own cards. */
export function FolderPage() {
  const { t } = useTranslation('decks');
  const { folderId = '' } = useParams();
  const navigate = useNavigate();
  const db = useDb();
  const tick = useTick(60_000);
  const tree = useLiveQuery(
    async () => buildDeckTree(await listFolders(db), await listDecks(db)),
    [db],
  );
  const counts = useLiveQuery(() => countsPerDeck(db, Date.now()), [db, tick]);
  // The search box is kept in the address (?q=), so Back from a result returns to the same results.
  const { input, setInput, query } = useSearchQuery();
  const index = useSearchIndex(query !== '');

  if (!tree) return <p aria-busy="true">{t('deck.loading')}</p>;
  const node = tree.folders.get(folderId);
  if (!node) {
    return (
      <div>
        <h1 className="text-xl font-semibold">{t('deck.notFound.title')}</h1>
        <p className="mt-2">
          <Trans
            t={t}
            i18nKey="folder.notFoundBody"
            components={{ back: <Link className="underline" to="/decks" /> }}
          />
        </p>
      </div>
    );
  }

  const total = countsUnder(node, counts);
  const own = node.ownDeck;
  const ownCards = own ? (counts?.get(own.id)?.total ?? 0) : 0;

  return (
    <div>
      <DeckTrail trail={folderTrail(tree.folders, node.folder.parentId)} />
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{node.title}</h1>
          <p
            className="mt-1 text-sm text-slate-600 dark:text-slate-400"
            data-testid="folder-counts"
          >
            {counts
              ? t('folder.summary', { count: total.total, due: total.due, unseen: total.unseen })
              : t('cardCount', { count: total.total })}
          </p>
          <div className="mt-2 -ml-2 flex flex-wrap items-center gap-1">
            <FolderActions
              folder={node.folder}
              onDeleted={() =>
                void navigate(
                  node.folder.parentId && tree.folders.has(node.folder.parentId)
                    ? `/folders/${node.folder.parentId}`
                    : '/decks',
                )
              }
            />
          </div>
        </div>
        <div className="flex gap-2">
          <ExportButton scope={{ kind: 'folder', id: node.folder.id }} />
          <StudyDeckButton to={studyPath(node)} cards={total.total} />
        </div>
      </header>

      <div className="mb-4">
        <label htmlFor="folder-search" className="sr-only">
          {t('folder.searchLabel')}
        </label>
        <input
          id="folder-search"
          type="search"
          className={inputClass}
          placeholder={t('folder.searchPlaceholder')}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
      </div>

      {query ? (
        <SearchResults
          index={index}
          query={query}
          scope={folderKey(node.id)}
          scopeTitle={node.title}
        />
      ) : (
        <>
          {node.children.length > 0 && (
            <section aria-labelledby="subdecks-heading" className="mb-6">
              <h2 id="subdecks-heading" className="mb-2 text-lg font-semibold">
                {t('folder.subdecks', { n: node.children.length })}
              </h2>
              <ul className="space-y-2">
                {node.children.map((child) => (
                  <SubdeckRow key={child.id} node={child} counts={counts} />
                ))}
              </ul>
            </section>
          )}

          {own && (
            <section aria-labelledby="own-cards-heading" className="mb-6">
              <h2 id="own-cards-heading" className="mb-2 text-lg font-semibold">
                {t('folder.ownCards', { n: ownCards })}
              </h2>
              <Link
                className="inline-flex items-center underline pointer-coarse:min-h-11"
                to={`/decks/${own.id}`}
              >
                {t('folder.openOwn', { count: ownCards, title: node.title })}
              </Link>
            </section>
          )}

          {node.children.length === 0 && !own && (
            <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
              {t('folder.empty')}
            </p>
          )}
        </>
      )}
    </div>
  );
}
