import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { Button } from '../../components/Button.tsx';
import { inputClass } from '../../components/Field.tsx';
import { searchCities } from './openMeteo.ts';
import type { Place } from './place.ts';
import { WEATHER_SETTINGS_HASH } from './WeatherChip.tsx';
import { useWeather } from './WeatherContext.tsx';

const ATTRIBUTION_URL = 'https://open-meteo.com/';
const linkClass = 'inline-flex items-center underline pointer-coarse:min-h-11';
const LICENCE_URL = 'https://creativecommons.org/licenses/by/4.0/';

type Search =
  | { state: 'idle' }
  | { state: 'searching' }
  | { state: 'results'; places: Place[] }
  | { state: 'failed' };

/** Type a city, pick one of up to five matches. Only the typed text is sent, and only when you search. */
function CitySearch({ onPick }: { onPick: (place: Place) => void }) {
  const { t } = useTranslation('settings');
  const [name, setName] = useState('');
  const [search, setSearch] = useState<Search>({ state: 'idle' });
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => request.current?.abort(), []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = name.trim();
    if (text.length < 2) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSearch({ state: 'searching' });
    searchCities(text, controller.signal)
      .then((places) => {
        if (request.current === controller) setSearch({ state: 'results', places });
      })
      .catch(() => {
        if (request.current === controller) setSearch({ state: 'failed' });
      });
  };

  return (
    <div className="space-y-2">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <label className="min-w-48 flex-1 text-sm font-medium">
          {t('weather.cityLabel')}
          <input
            className={`${inputClass} mt-1 font-normal`}
            value={name}
            maxLength={80}
            autoComplete="off"
            placeholder={t('weather.cityPlaceholder')}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <Button type="submit" disabled={name.trim().length < 2 || search.state === 'searching'}>
          {t('weather.search')}
        </Button>
      </form>
      <div role="status" className="text-sm text-slate-600 dark:text-slate-400">
        {search.state === 'searching' && t('weather.searching')}
        {search.state === 'failed' && t('weather.searchFailed')}
        {search.state === 'results' && search.places.length === 0 && t('weather.noCities')}
        {search.state === 'results' && search.places.length > 0 && t('weather.pickCity')}
      </div>
      {search.state === 'results' && search.places.length > 0 && (
        <ul className="space-y-1">
          {search.places.map((place) => (
            <li key={`${place.latitude},${place.longitude}`}>
              <Button
                className="w-full justify-start"
                onClick={() => {
                  setSearch({ state: 'idle' });
                  setName('');
                  onPick(place);
                }}
              >
                {place.name}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Settings → Appearance: switch live weather on or off, choose where, and see what is shared. */
export function WeatherSettings() {
  const { t } = useTranslation('settings');
  const weather = useWeather();
  const [confirming, setConfirming] = useState(false);
  const section = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  // The Home weather chip links here; the router does not scroll to a hash by itself.
  useEffect(() => {
    if (hash === `#${WEATHER_SETTINGS_HASH}`) section.current?.scrollIntoView?.({ block: 'start' });
  }, [hash]);

  const statusText = () => {
    switch (weather.status) {
      case 'locating':
        return t('weather.status.locating');
      case 'loading':
        return t('weather.status.loading');
      case 'ready':
        return t('weather.status.ready', {
          scene: t(`weather.conditions.${weather.weather?.scene ?? 'clear'}`),
          temperature: weather.weather?.temperature,
          place: weather.place?.name,
        });
      case 'unavailable':
        return t('weather.status.unavailable');
      case 'needs-place':
        return weather.lookupFailed
          ? t('weather.status.lookupFailed')
          : t('weather.status.needsPlace');
      case 'off':
        return '';
    }
  };

  return (
    <section
      ref={section}
      aria-labelledby={WEATHER_SETTINGS_HASH}
      className="scroll-mt-20 space-y-3"
      data-testid="weather-settings"
    >
      <h3 id={WEATHER_SETTINGS_HASH} className="text-sm font-medium">
        {t('weather.title')}
      </h3>
      {!weather.enabled ? (
        <>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t('weather.intro')}</p>
          {!confirming ? (
            <Button onClick={() => setConfirming(true)}>{t('weather.turnOn')}</Button>
          ) : (
            <div
              className="space-y-3 rounded-lg border border-slate-300 p-3 dark:border-slate-600"
              data-testid="weather-consent"
            >
              <p className="text-sm">{t('weather.consent')}</p>
              <ul className="list-disc space-y-1 pl-5 text-sm">
                <li>{t('weather.sends.coordinates')}</li>
                <li>{t('weather.sends.city')}</li>
                <li>{t('weather.sends.ip')}</li>
              </ul>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  onClick={() => {
                    setConfirming(false);
                    weather.enableWithApproximateLocation();
                  }}
                >
                  {t('weather.useApproximate')}
                </Button>
                <Button variant="ghost" onClick={() => setConfirming(false)}>
                  {t('weather.cancel')}
                </Button>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400">{t('weather.orCity')}</p>
              <CitySearch
                onPick={(place) => {
                  setConfirming(false);
                  weather.enableWithPlace(place);
                }}
              />
            </div>
          )}
        </>
      ) : (
        <>
          <p role="status" className="text-sm" data-testid="weather-status">
            {statusText()}
          </p>
          {weather.place && (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t(`weather.source.${weather.place.source}`, { place: weather.place.name })}
            </p>
          )}
          <CitySearch onPick={weather.enableWithPlace} />
          <div className="flex flex-wrap gap-2">
            <Button onClick={weather.disable}>{t('weather.turnOff')}</Button>
            {weather.place && (
              <Button variant="ghost" onClick={weather.forget}>
                {t('weather.forget')}
              </Button>
            )}
          </div>
        </>
      )}
      <p className="text-xs text-slate-600 dark:text-slate-400">
        {t('weather.credit')}{' '}
        <a className={linkClass} href={ATTRIBUTION_URL} target="_blank" rel="noreferrer noopener">
          Open-Meteo.com
        </a>{' '}
        (
        <a className={linkClass} href={LICENCE_URL} target="_blank" rel="noreferrer noopener">
          CC BY 4.0
        </a>
        )
      </p>
    </section>
  );
}
