import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { WeatherIcon } from './WeatherIcon.tsx';
import { useWeather } from './WeatherContext.tsx';

export const WEATHER_SETTINGS_HASH = 'weather-heading';

/** A small weather icon with the place, temperature and rain chance. Shown only once live weather is on; links to its settings. */
export function WeatherChip() {
  const { t } = useTranslation('home');
  const { enabled, status, place, weather } = useWeather();
  if (!enabled) return null;

  const rain =
    weather?.rainChance === null || weather === undefined
      ? undefined
      : t('weather.rain', { percent: weather.rainChance });
  const first = weather ? (place?.name ?? '') : t(`weather.${status}`);
  const second = weather ? [`${weather.temperature} °C`, rain].filter(Boolean).join(' · ') : '';
  const label = weather
    ? t('weather.label', {
        condition: t(`weather.conditions.${weather.scene}`),
        place: place?.name,
        details: second,
      })
    : t('weather.labelUnknown', { status: first });

  return (
    <Link
      to={{ pathname: '/settings', hash: WEATHER_SETTINGS_HASH }}
      aria-label={label}
      title={label}
      data-testid="weather-chip"
      className="flex max-w-full items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-100 pointer-coarse:min-h-11 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      <WeatherIcon scene={weather?.scene ?? 'cloudy'} isDay={weather?.isDay ?? true} />
      <span className="grid min-w-0 text-left leading-tight">
        <span className="max-w-52 truncate text-sm font-semibold">{first}</span>
        {second && (
          <span className="truncate text-xs text-slate-600 dark:text-slate-400">{second}</span>
        )}
      </span>
    </Link>
  );
}
