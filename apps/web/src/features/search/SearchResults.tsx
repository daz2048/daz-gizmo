import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button } from '../../components/Button.tsx';
import { Badge } from '../../components/Field.tsx';
import { Highlighted } from './Highlighted.tsx';
import {
  CARD_LIMIT,
  DECK_LIMIT,
  searchGrouped,
  type SearchHit,
  type SearchIndex,
} from './searchIndex.ts';

const PATH_SEGMENTS = 3;
const SEPARATOR = ' › ';

/** `A › B › C`, keeping the nearest levels when it is deep: the whole path stays in the tooltip. */
const pathLabel = (path: readonly string[]) =>
  (path.length > PATH_SEGMENTS ? ['…', ...path.slice(-PATH_SEGMENTS)] : path).join(SEPARATOR);

function ResultItem({ hit }: { hit: SearchHit }) {
  const { t } = useTranslation(['search', 'cards']);
  const title = hit.title || t(hit.hasImage ? 'cards:snippet.image' : 'cards:snippet.empty');
  return (
    <li data-testid="search-result">
      <Link
        to={hit.href}
        className="block rounded-lg border border-slate-200 bg-white p-3 hover:border-indigo-400 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="mb-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <Badge tone={hit.kind === 'deck' ? 'new' : 'neutral'}>
            {hit.kind === 'deck' ? t('kind.deck') : t('kind.card')}
          </Badge>
          {hit.archived && <Badge>{t('badge.archived')}</Badge>}
          {hit.hasImage && <Badge>{t('badge.image')}</Badge>}
          {hit.path.length > 0 && (
            <span className="text-xs text-slate-500" title={hit.path.join(SEPARATOR)}>
              {t('inPath', { path: pathLabel(hit.path) })}
            </span>
          )}
        </div>
        <p className="font-medium">
          <Highlighted text={title} terms={hit.terms} />
        </p>
        {hit.snippet && (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            <Highlighted text={hit.snippet} terms={hit.terms} />
          </p>
        )}
      </Link>
    </li>
  );
}

interface SectionProps {
  title: string;
  hits: readonly SearchHit[];
  total: number;
  onMore: () => void;
}

function Section({ title, hits, total, onMore }: SectionProps) {
  const { t } = useTranslation('search');
  const headingId = useId();
  if (total === 0) return null;
  return (
    <section aria-labelledby={headingId} className="mt-4">
      <h2 id={headingId} className="mb-2 text-lg font-semibold">
        {title}
      </h2>
      <ul className="space-y-2">
        {hits.map((hit) => (
          <ResultItem key={hit.id} hit={hit} />
        ))}
      </ul>
      {total > hits.length && (
        <div className="mt-3 text-center">
          <Button onClick={onMore}>{t('showMore', { remaining: total - hits.length })}</Button>
        </div>
      )}
    </section>
  );
}

interface SearchResultsProps {
  /** `undefined` while the first index is being built. */
  index: SearchIndex | undefined;
  query: string;
  /** A place key (`folderKey(id)`): search only what lies beneath it. */
  scope?: string | undefined;
  /** Its name, for the messages. */
  scopeTitle?: string | undefined;
}

/** Decks first, then cards, each with where it lives and the matched words marked. */
export function SearchResults({ index, query, scope, scopeTitle }: SearchResultsProps) {
  const { t } = useTranslation('search');
  const key = `${scope ?? ''}\n${query}`;
  // "Show more" starts over whenever the question changes.
  const [more, setMore] = useState({ key, decks: DECK_LIMIT, cards: CARD_LIMIT });
  const limits = more.key === key ? more : { key, decks: DECK_LIMIT, cards: CARD_LIMIT };
  const found = useMemo(
    () =>
      index && query
        ? searchGrouped(index, query, {
            ...(scope ? { within: scope } : {}),
            deckLimit: limits.decks,
            cardLimit: limits.cards,
          })
        : undefined,
    [index, query, scope, limits.decks, limits.cards],
  );

  if (!query) {
    return (
      <p className="text-sm text-slate-500">
        {scopeTitle ? t('hintIn', { deck: scopeTitle }) : t('hint')}
      </p>
    );
  }
  if (!found) return null;
  const total = found.deckTotal + found.cardTotal;
  if (total === 0) {
    return (
      <p role="status">
        {scopeTitle ? t('noResultsIn', { query, deck: scopeTitle }) : t('noResults', { query })}
      </p>
    );
  }
  return (
    <>
      <p role="status" className="text-sm text-slate-600 dark:text-slate-400">
        {t('resultCount', { count: total })}
      </p>
      <Section
        title={t('section.decks', { n: found.deckTotal })}
        hits={found.decks}
        total={found.deckTotal}
        onMore={() => setMore({ ...limits, decks: limits.decks + DECK_LIMIT * 2 })}
      />
      <Section
        title={t('section.cards', { n: found.cardTotal })}
        hits={found.cards}
        total={found.cardTotal}
        onMore={() => setMore({ ...limits, cards: limits.cards + CARD_LIMIT * 2 })}
      />
    </>
  );
}
