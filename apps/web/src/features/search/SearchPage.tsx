import { useLiveQuery } from 'dexie-react-hooks';
import { Fragment, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { useDb } from '../../components/DbContext.tsx';
import { Badge, inputClass } from '../../components/Field.tsx';
import { useDebounced } from '../../lib/hooks.ts';
import { getSearchIndex, highlightSegments, searchIndex, type SearchHit } from './searchIndex.ts';

function Highlighted({ text, terms }: { text: string; terms: readonly string[] }) {
  return (
    <>
      {highlightSegments(text, terms).map((seg, i) => (
        <Fragment key={i}>
          {seg.match ? (
            <mark className="rounded bg-amber-300/60 px-0.5 text-inherit dark:bg-amber-500/40">
              {seg.text}
            </mark>
          ) : (
            seg.text
          )}
        </Fragment>
      ))}
    </>
  );
}

export function SearchPage() {
  const { t } = useTranslation('search');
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
      <h1 className="mb-3 text-2xl font-semibold">{t('title')}</h1>
      <label htmlFor="global-search" className="sr-only">
        {t('label')}
      </label>
      <input
        id="global-search"
        type="search"
        autoFocus
        className={inputClass}
        placeholder={t('placeholder')}
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />
      <div className="mt-4" aria-live="polite">
        {hits === null ? (
          <p className="text-sm text-slate-500">{t('hint')}</p>
        ) : hits.length === 0 ? (
          <p>{t('noResults', { query: debounced.trim() })}</p>
        ) : (
          <>
            <p className="mb-2 text-sm text-slate-600 dark:text-slate-400">
              {t('resultCount', { count: hits.length })}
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
                        {hit.kind === 'deck' ? t('kind.deck') : t('kind.card')}
                      </Badge>
                      {hit.kind === 'card' && (
                        <span className="text-xs text-slate-500">
                          {decks?.get(hit.deckId)
                            ? t('inDeck', { deck: decks.get(hit.deckId) })
                            : t('inUnknownDeck')}
                        </span>
                      )}
                    </div>
                    <p className="font-medium">
                      <Highlighted text={hit.title} terms={hit.terms} />
                    </p>
                    {hit.kind === 'card' && hit.snippet && (
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        <Highlighted text={hit.snippet} terms={hit.terms} />
                      </p>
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
