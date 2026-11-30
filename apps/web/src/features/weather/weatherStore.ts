import { SCENES } from '../scenery/sky.ts';
import { parsePlace, placeKey, type Place } from './place.ts';
import type { Weather } from './openMeteo.ts';

export const WEATHER_KEY = 'julia-studyfox.weather';

/** The last good answer, so a reload shows the scene at once and an offline start keeps it until it is stale. */
export interface WeatherCache {
  placeKey: string;
  weather: Weather;
  /** When it was fetched (ms since epoch). */
  fetchedAt: number;
}

export interface WeatherStore {
  version: 1;
  place?: Place;
  cache?: WeatherCache;
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function parseCache(raw: unknown, place: Place | undefined): WeatherCache | undefined {
  const value = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const weather = (
    typeof value['weather'] === 'object' && value['weather'] !== null ? value['weather'] : {}
  ) as Record<string, unknown>;
  const periods = weather['periods'];
  if (
    !place ||
    value['placeKey'] !== placeKey(place) ||
    !finite(value['fetchedAt']) ||
    !finite(weather['observedAt']) ||
    !finite(weather['temperature']) ||
    typeof weather['isDay'] !== 'boolean' ||
    !Array.isArray(periods)
  ) {
    return undefined;
  }
  if (!SCENES.some((scene) => scene === weather['scene'])) return undefined;
  return {
    placeKey: value['placeKey'],
    fetchedAt: value['fetchedAt'],
    weather: weather as unknown as Weather,
  };
}

/** Anything unreadable is dropped, never thrown: a corrupt value just means "no place chosen yet". */
export function readWeatherStore(storage: Pick<Storage, 'getItem'> | undefined): WeatherStore {
  try {
    const raw = storage?.getItem(WEATHER_KEY);
    const value = (raw ? JSON.parse(raw) : {}) as Record<string, unknown>;
    let place: Place | undefined;
    try {
      place = parsePlace(value['place']);
    } catch {
      place = undefined;
    }
    const cache = parseCache(value['cache'], place);
    return { version: 1, ...(place ? { place } : {}), ...(cache ? { cache } : {}) };
  } catch {
    return { version: 1 };
  }
}

export function writeWeatherStore(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined,
  store: WeatherStore,
): void {
  try {
    if (!store.place) storage?.removeItem(WEATHER_KEY);
    else storage?.setItem(WEATHER_KEY, JSON.stringify(store));
  } catch {
    // Private browsing can refuse storage; the place then lasts until the tab closes.
  }
}
