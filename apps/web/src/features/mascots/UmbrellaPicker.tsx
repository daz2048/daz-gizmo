import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { GemIcon } from '../../components/icons.tsx';
import { useAppearance } from '../appearance/AppearanceContext.tsx';
import { umbrellaCosmetic } from '../gems/cosmetics.ts';
import { useGemsEnabled, useLedger } from '../gems/hooks.ts';
import { UmbrellaArt } from './MascotUmbrella.tsx';
import { UMBRELLA_CHOICES } from './umbrellas.ts';

const optionClass = (selected: boolean) =>
  `flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium pointer-coarse:min-h-11 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-indigo-500 ${
    selected
      ? 'border-indigo-500 bg-indigo-50 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-100'
      : 'border-slate-300 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800'
  }`;

/** Settings control: the umbrella the mascot holds when it rains, or none. */
export function UmbrellaPicker() {
  const { t } = useTranslation('settings');
  const { appearance, update } = useAppearance();
  const ledger = useLedger();
  const gemsOn = useGemsEnabled() === true;
  return (
    <fieldset className="space-y-2" data-testid="umbrella-picker">
      <legend className="mb-1 text-sm font-medium">{t('umbrella.legend')}</legend>
      <div className="flex flex-wrap gap-2">
        {UMBRELLA_CHOICES.map((id) => {
          const name = t(`umbrella.names.${id}`);
          const art =
            id === 'none' ? null : <UmbrellaArt umbrella={id} className="h-6 w-auto shrink-0" />;
          const cosmetic = umbrellaCosmetic(id);
          if (cosmetic && !ledger?.owned.has(cosmetic.id)) {
            return gemsOn ? (
              <Link
                key={id}
                to="/gems#looks-heading"
                className={`${optionClass(false)} opacity-75`}
                aria-label={t('umbrella.locked', { name, count: cosmetic.price })}
                data-testid={`umbrella-locked-${id}`}
              >
                {art}
                {name}
                <span aria-hidden="true" className="flex items-center gap-0.5 text-xs">
                  🔒 <GemIcon size={14} />
                  {cosmetic.price}
                </span>
              </Link>
            ) : null;
          }
          return (
            <label key={id} className={optionClass(appearance.umbrella === id)}>
              <input
                type="radio"
                name="umbrella"
                className="sr-only"
                value={id}
                checked={appearance.umbrella === id}
                onChange={() => update({ umbrella: id })}
              />
              {art}
              {name}
            </label>
          );
        })}
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-400">{t('umbrella.help')}</p>
    </fieldset>
  );
}
