import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { inputClass } from '../../components/Field.tsx';
import { SearchIcon } from '../../components/icons.tsx';
import { searchPath } from './searchQuery.ts';

/** Search from any page: a box in the top bar, or on a phone a button that opens the search page. */
export function QuickSearch({ buttonClass }: { buttonClass: string }) {
  const { t } = useTranslation(['shell', 'search']);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  // Home and Search have a search box of their own, and a study session needs the whole screen.
  if (
    pathname === '/' ||
    pathname === '/search' ||
    pathname === '/study' ||
    pathname.startsWith('/study/')
  ) {
    return null;
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void navigate(searchPath(text));
    setText('');
  };

  return (
    <>
      <form role="search" onSubmit={submit} className="hidden min-w-0 flex-1 md:block md:max-w-sm">
        <label htmlFor="quick-search" className="sr-only">
          {t('search:label')}
        </label>
        <input
          id="quick-search"
          type="search"
          data-search-target
          className={`${inputClass} rounded-full`}
          placeholder={t('search:placeholder')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </form>
      <Link to="/search" aria-label={t('shell:nav.search')} className={`${buttonClass} md:hidden`}>
        <SearchIcon size={18} />
      </Link>
    </>
  );
}
