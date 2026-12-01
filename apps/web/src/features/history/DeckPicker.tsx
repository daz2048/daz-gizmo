import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { deckOptions, type DeckDirectory } from './format.ts';

export const selectClass =
  'rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm pointer-coarse:min-h-11 dark:border-slate-600 dark:bg-slate-800';

export function DeckPicker({ decks }: { decks: DeckDirectory }) {
  const { t } = useTranslation('history');
  const [params, setParams] = useSearchParams();
  const options = deckOptions(decks.tree);
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{t('filters.deck')}</span>
      <select
        className={selectClass}
        value={params.get('deck') ?? ''}
        onChange={(e) =>
          setParams(
            (p) => {
              if (e.target.value) p.set('deck', e.target.value);
              else p.delete('deck');
              return p;
            },
            { replace: true },
          )
        }
      >
        <option value="">{t('filters.allDecks')}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {`${'\u00a0\u00a0'.repeat(o.depth)}${o.label}`}
          </option>
        ))}
      </select>
    </label>
  );
}
