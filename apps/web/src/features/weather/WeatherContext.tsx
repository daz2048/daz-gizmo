import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAppearance } from '../appearance/AppearanceContext.tsx';
import { browserStorage } from '../theme/theme.ts';
import { estimateLocation } from './ipLocation.ts';
import { MAX_AGE_SECONDS, fetchWeather, type Weather } from './openMeteo.ts';
import { placeKey, type Place } from './place.ts';
import { readWeatherStore, writeWeatherStore } from './weatherStore.ts';

/**
 * off: live weather is switched off. needs-place: on, but no place yet (or the approximate lookup failed).
 * locating / loading: a request is under way. ready: `weather` is fresh. unavailable: the last request failed.
 */
export type WeatherStatus =
  'off' | 'needs-place' | 'locating' | 'loading' | 'ready' | 'unavailable';

export interface WeatherState {
  enabled: boolean;
  status: WeatherStatus;
  place: Place | undefined;
  /** Only ever a fresh answer for `place`; never another place's weather. */
  weather: Weather | undefined;
  /** True after the approximate lookup failed: the person is asked to type a city instead. */
  lookupFailed: boolean;
  /** Switch live weather on by asking ipwho.is for an approximate place (this reveals the IP address). */
  enableWithApproximateLocation: () => void;
  /** Switch live weather on for a place the person picked. */
  enableWithPlace: (place: Place) => void;
  /** Switch it off. The place stays for next time. */
  disable: () => void;
  /** Forget the place and its cached weather, and switch off. */
  forget: () => void;
}

const WeatherContext = createContext<WeatherState | null>(null);

const REFRESH_MS = 30 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const isFresh = (weather: Weather, now: number) =>
  now / 1000 - weather.observedAt <= MAX_AGE_SECONDS;

export function WeatherProvider({ children }: { children: ReactNode }) {
  const { appearance, update } = useAppearance();
  const enabled = appearance.liveWeather;
  const [place, setPlace] = useState<Place | undefined>(
    () => readWeatherStore(browserStorage()).place,
  );
  const [weather, setWeather] = useState<Weather | undefined>(() => {
    const { cache } = readWeatherStore(browserStorage());
    return cache && isFresh(cache.weather, Date.now()) ? cache.weather : undefined;
  });
  const [loading, setLoading] = useState(() => weather === undefined);
  const [locating, setLocating] = useState(false);
  const [lookupFailed, setLookupFailed] = useState(false);
  const lastFetch = useRef(readWeatherStore(browserStorage()).cache?.fetchedAt ?? 0);
  const inFlight = useRef(false);
  const revision = useRef(0);
  const request = useRef<AbortController | undefined>(undefined);
  /** Set by the first approximate lookup of this visit, chosen or automatic, so it never runs twice. */
  const autoLocated = useRef(false);

  const keep = useCallback(
    (next: Place | undefined, cached?: { weather: Weather; fetchedAt: number }) => {
      writeWeatherStore(browserStorage(), {
        version: 1,
        ...(next ? { place: next } : {}),
        ...(next && cached ? { cache: { placeKey: placeKey(next), ...cached } } : {}),
      });
    },
    [],
  );

  const choosePlace = useCallback(
    (next: Place) => {
      revision.current += 1;
      request.current?.abort();
      setLocating(false);
      setLookupFailed(false);
      setWeather(undefined);
      setLoading(true);
      lastFetch.current = 0;
      setPlace(next);
      keep(next);
      update({ liveWeather: true });
    },
    [keep, update],
  );

  const enableWithApproximateLocation = useCallback(() => {
    autoLocated.current = true;
    const mine = ++revision.current;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLocating(true);
    setLookupFailed(false);
    update({ liveWeather: true });
    void estimateLocation(controller.signal)
      .then((found) => {
        if (revision.current !== mine) return;
        setLocating(false);
        setWeather(undefined);
        setLoading(true);
        lastFetch.current = 0;
        setPlace(found);
        keep(found);
      })
      .catch(() => {
        if (revision.current !== mine) return;
        setLocating(false);
        setLookupFailed(true);
      });
  }, [keep, update]);

  const disable = useCallback(() => {
    revision.current += 1;
    request.current?.abort();
    setLocating(false);
    update({ liveWeather: false });
  }, [update]);

  const forget = useCallback(() => {
    revision.current += 1;
    request.current?.abort();
    setLocating(false);
    setLookupFailed(false);
    setPlace(undefined);
    setWeather(undefined);
    lastFetch.current = 0;
    keep(undefined);
    update({ liveWeather: false });
  }, [keep, update]);

  // On by default (ADR 0008): with no place yet, ask once per visit for an approximate one.
  useEffect(() => {
    if (!enabled || place || autoLocated.current) return;
    enableWithApproximateLocation();
  }, [enabled, place, enableWithApproximateLocation]);

  useEffect(() => {
    if (!enabled || !place) return;
    let current = true;
    const mine = revision.current;
    const load = () => {
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      inFlight.current = true;
      setLoading(true);
      fetchWeather(place, controller.signal)
        .then((fresh) => {
          if (!current || revision.current !== mine) return;
          inFlight.current = false;
          lastFetch.current = Date.now();
          setWeather(fresh);
          setLoading(false);
          keep(place, { weather: fresh, fetchedAt: lastFetch.current });
        })
        .catch(() => {
          if (!current || revision.current !== mine) return;
          inFlight.current = false;
          setLoading(false);
          // Try again in about five minutes rather than waiting out the full refresh interval.
          lastFetch.current = Date.now() - REFRESH_MS + RETRY_MS;
        });
    };
    const due = () => Date.now() - lastFetch.current >= REFRESH_MS;
    if (due()) load();
    else setLoading(false);
    const dueAndIdle = () => !document.hidden && !inFlight.current && due();
    const timer = window.setInterval(() => {
      if (dueAndIdle()) load();
    }, 60_000);
    const onVisible = () => {
      if (dueAndIdle()) load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      current = false;
      inFlight.current = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      request.current?.abort();
    };
  }, [enabled, place, keep]);

  const fresh = enabled && place && weather && isFresh(weather, Date.now()) ? weather : undefined;
  const shown: WeatherStatus = !enabled
    ? 'off'
    : locating
      ? 'locating'
      : !place
        ? 'needs-place'
        : fresh
          ? 'ready'
          : loading
            ? 'loading'
            : 'unavailable';

  const value = useMemo<WeatherState>(
    () => ({
      enabled,
      status: shown,
      lookupFailed,
      place,
      weather: fresh,
      enableWithApproximateLocation,
      enableWithPlace: choosePlace,
      disable,
      forget,
    }),
    [
      enabled,
      shown,
      lookupFailed,
      place,
      fresh,
      enableWithApproximateLocation,
      choosePlace,
      disable,
      forget,
    ],
  );
  return <WeatherContext.Provider value={value}>{children}</WeatherContext.Provider>;
}

export function useWeather(): WeatherState {
  const value = useContext(WeatherContext);
  if (!value) throw new Error('useWeather needs a WeatherProvider');
  return value;
}
