import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { inputClass } from '../../components/Field.tsx';
import { searchPath, useSearchQuery } from './searchQuery.ts';
import { SearchResults } from './SearchResults.tsx';
import { useSearchIndex } from './useSearchIndex.ts';

export function SearchPage() {
  const { t } = useTranslation('search');
  const { input, setInput, query } = useSearchQuery();
  const [params] = useSearchParams();
  const index = useSearchIndex();
  // `?in=` narrows the search to one deck and what is beneath it; a place that no longer exists is ignored.
  const requested = params.get('in') ?? undefined;
  const place = requested ? index?.places.get(requested) : undefined;
  const scope = place ? requested : undefined;
  const scopeTitle = place?.trail.at(-1);

  return (
    <div>
      <h1 className="mb-3 text-2xl font-semibold">{t('title')}</h1>
      <label htmlFor="global-search" className="sr-only">
        {t('label')}
      </label>
      <input
        id="global-search"
        type="search"
        data-search-target
        autoFocus
        className={inputClass}
        placeholder={t('placeholder')}
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />
      {scopeTitle && (
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {t('scope.in', { deck: scopeTitle })} ·{' '}
          <Link
            className="inline-flex items-center underline pointer-coarse:min-h-11"
            to={searchPath(query)}
          >
            {t('scope.everywhere')}
          </Link>
        </p>
      )}
      <div className="mt-4">
        <SearchResults index={index} query={query} scope={scope} scopeTitle={scopeTitle} />
      </div>
    </div>
  );
}
