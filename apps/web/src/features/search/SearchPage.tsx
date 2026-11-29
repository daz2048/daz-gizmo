import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useDb } from '../../components/DbContext.tsx';
import { Badge, inputClass } from '../../components/Field.tsx';
import { useDebounced } from '../../lib/hooks.ts';
import { pluralise } from '../../lib/format.ts';
import { getSearchIndex, searchIndex, type SearchHit } from './searchIndex.ts';

export function SearchPage() {
  const db = useDb();
  const [params, setParams] = useSearchParams();
  const urlQuery = params.get('q') ?? '';
  const [input, setInput] = useState(urlQuery);
  const debounced = useDebounced(input, 200);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const setParamsRef = useRef(setParams);
  setParamsRef.current = setParams;
  const decks = useLiveQuery(
    async () => new Map((await db.decks.toArray()).map((d) => [d.id, d.title])),
    [db],
  );

  useEffect(() => {
    const q = debounced.trim();
    setParamsRef.current(q ? { q } : {}, { replace: true });
    if (!q) {
      setHits(null);
      return;
    }
    let cancelled = false;
    void getSearchIndex(db).then((index) => {
      if (!cancelled) setHits(searchIndex(index, q, { limit: 100 }));
    });
    return () => {
      cancelled = true;
    };
  }, [db, debounced]);

  return (
    <div>
      <h1 className="mb-3 text-2xl font-semibold">Search</h1>
      <label htmlFor="global-search" className="sr-only">
        Search cards and decks
      </label>
      <input
        id="global-search"
        type="search"
        autoFocus
        className={inputClass}
        placeholder="Search cards and decks"
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />
      <div className="mt-4" aria-live="polite">
        {hits === null ? (
          <p className="text-sm text-slate-500">Type to search all cards and decks.</p>
        ) : hits.length === 0 ? (
          <p>No results for “{debounced.trim()}”.</p>
        ) : (
          <>
            <p className="mb-2 text-sm text-slate-600 dark:text-slate-400">
              {pluralise(hits.length, 'result')}
            </p>
            <ul className="space-y-2">
              {hits.map((hit) => (
                <li key={hit.id}>
                  <Link
                    to={
                      hit.kind === 'deck'
                        ? `/decks/${hit.deckId}`
                        : `/decks/${hit.deckId}?card=${hit.cardId}`
                    }
                    className="block rounded-lg border border-slate-200 bg-white p-3 hover:border-indigo-400 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="mb-0.5 flex items-center gap-2">
                      <Badge tone={hit.kind === 'deck' ? 'new' : 'neutral'}>
                        {hit.kind === 'deck' ? 'Deck' : 'Card'}
                      </Badge>
                      {hit.kind === 'card' && (
                        <span className="text-xs text-slate-500">
                          in {decks?.get(hit.deckId) ?? 'deck'}
                        </span>
                      )}
                    </div>
                    <p className="font-medium">{hit.title}</p>
                    {hit.kind === 'card' && hit.snippet && (
                      <p className="text-sm text-slate-600 dark:text-slate-400">{hit.snippet}</p>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
