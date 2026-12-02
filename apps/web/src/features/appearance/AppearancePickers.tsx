import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { GemIcon } from '../../components/icons.tsx';
import { paletteCosmetic } from '../gems/cosmetics.ts';
import { useGemsEnabled, useLedger } from '../gems/hooks.ts';
import { SCENES, TIMES_OF_DAY } from '../scenery/sky.ts';
import { useWeather } from '../weather/WeatherContext.tsx';
import { useTheme } from '../theme/ThemeContext.tsx';
import { prefersReducedMotion } from '../scenery/motion.ts';
import { BACKGROUNDS } from './appearance.ts';
import { useAppearance } from './AppearanceContext.tsx';
import { palettesFor, type DarkPalette, type LightPalette, type Palette } from './palettes.ts';

const optionClass = (selected: boolean) =>
  `flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-indigo-500 ${
    selected
      ? 'border-indigo-500 bg-indigo-50 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-100'
      : 'border-slate-300 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800'
  }`;

/** A tiny preview: page colour with a surface card and the accent, drawn with the palette's own colours. */
function Swatch({ palette }: { palette: Palette }) {
  const [page, surface, accent] = palette.swatch;
  return (
    <span
      aria-hidden="true"
      className="relative block size-9 overflow-hidden rounded-md border border-slate-300 dark:border-slate-600"
      style={{ background: page }}
    >
      <span
        className="absolute inset-x-1 top-1 bottom-3 rounded-sm"
        style={{ background: surface }}
      />
      <span
        className="absolute inset-x-1 bottom-1 h-1.5 rounded-full"
        style={{ background: accent }}
      />
    </span>
  );
}

function PaletteGroup({ mode }: { mode: 'light' | 'dark' }) {
  const { t } = useTranslation('settings');
  const { appearance, update } = useAppearance();
  const current = mode === 'light' ? appearance.lightPalette : appearance.darkPalette;
  const ledger = useLedger();
  const gemsOn = useGemsEnabled() === true;
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium">{t(`palette.legend.${mode}`)}</legend>
      <div className="flex flex-wrap gap-2">
        {palettesFor(mode).map((palette) => {
          const cosmetic = paletteCosmetic(palette.id);
          if (cosmetic && !ledger?.owned.has(cosmetic.id)) {
            return gemsOn ? (
              <Link
                key={palette.id}
                to="/gems#looks-heading"
                className={`${optionClass(false)} opacity-75`}
                aria-label={t('palette.locked', {
                  name: t(`palette.names.${palette.id}`),
                  count: cosmetic.price,
                })}
              >
                <Swatch palette={palette} />
                {t(`palette.names.${palette.id}`)}
                <span aria-hidden="true" className="flex items-center gap-0.5 text-xs">
                  🔒 <GemIcon size={14} />
                  {cosmetic.price}
                </span>
              </Link>
            ) : null;
          }
          return (
            <label key={palette.id} className={optionClass(current === palette.id)}>
              <input
                type="radio"
                name={`palette-${mode}`}
                className="sr-only"
                value={palette.id}
                checked={current === palette.id}
                onChange={() =>
                  update(
                    mode === 'light'
                      ? { lightPalette: palette.id as LightPalette }
                      : { darkPalette: palette.id as DarkPalette },
                  )
                }
              />
              <Swatch palette={palette} />
              {t(`palette.names.${palette.id}`)}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Settings control: one palette for the light look and one for the dark look; the one in use is shown first. */
export function PalettePicker() {
  const { t } = useTranslation('settings');
  const { resolved } = useTheme();
  const order = resolved === 'dark' ? (['dark', 'light'] as const) : (['light', 'dark'] as const);
  return (
    <div className="space-y-4">
      {order.map((mode) => (
        <PaletteGroup key={mode} mode={mode} />
      ))}
      <p className="text-sm text-slate-600 dark:text-slate-400">{t('palette.help')}</p>
    </div>
  );
}

export function BackgroundPicker() {
  const { t } = useTranslation('settings');
  const { appearance, update } = useAppearance();
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium">{t('background.legend')}</legend>
      <div className="flex flex-wrap gap-2">
        {BACKGROUNDS.map((background) => (
          <label key={background} className={optionClass(appearance.background === background)}>
            <input
              type="radio"
              name="background"
              className="sr-only"
              value={background}
              checked={appearance.background === background}
              onChange={() => update({ background })}
            />
            {t(`background.${background}`)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function RadioRow<T extends string>({
  name,
  legend,
  values,
  current,
  label,
  onPick,
}: {
  name: string;
  legend: string;
  values: readonly T[];
  current: T;
  label: (value: T) => string;
  onPick: (value: T) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {values.map((value) => (
          <label key={value} className={optionClass(current === value)}>
            <input
              type="radio"
              name={name}
              className="sr-only"
              value={value}
              checked={current === value}
              onChange={() => onPick(value)}
            />
            {label(value)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Toggle({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: string;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
      <input
        type="checkbox"
        className="size-4 accent-indigo-600"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {children}
    </label>
  );
}

/** Shown while the background is "Scenery": which sky to draw, when, and whether it moves. */
export function SceneryControls() {
  const { t } = useTranslation('settings');
  const { appearance, update } = useAppearance();
  const weather = useWeather();
  if (appearance.background !== 'scenery') return null;
  const following = weather.status === 'ready';
  return (
    <div className="space-y-4" data-testid="scenery-controls">
      {following ? (
        <p className="text-sm" data-testid="scenery-following">
          {t('scenery.following', { place: weather.place?.name })}
        </p>
      ) : (
        <>
          <RadioRow
            name="scene"
            legend={t('scenery.scene.legend')}
            values={SCENES}
            current={appearance.scene}
            label={(value) => t(`scenery.scene.${value}`)}
            onPick={(scene) => update({ scene })}
          />
          <RadioRow
            name="time"
            legend={t('scenery.time.legend')}
            values={TIMES_OF_DAY}
            current={appearance.time}
            label={(value) => t(`scenery.time.${value}`)}
            onPick={(time) => update({ time })}
          />
          <Toggle checked={appearance.windy} onChange={(windy) => update({ windy })}>
            {t('scenery.windy')}
          </Toggle>
        </>
      )}
      <div className="space-y-2">
        <Toggle
          checked={appearance.animations ?? !prefersReducedMotion()}
          onChange={(animations) => update({ animations })}
        >
          {t('scenery.animations')}
        </Toggle>
        <Toggle
          checked={appearance.calmWhileStudying}
          onChange={(calmWhileStudying) => update({ calmWhileStudying })}
        >
          {t('scenery.calm')}
        </Toggle>
        <p className="text-sm text-slate-600 dark:text-slate-400">{t('scenery.help')}</p>
      </div>
    </div>
  );
}
