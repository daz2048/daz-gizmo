import type { SceneId, SolarPeriod } from '../scenery/sky.ts';
import { getJson } from './http.ts';
import { parsePlace, placeName, type Place } from './place.ts';
import { sceneForCode, WINDY_KMH } from './weatherCode.ts';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';

/** An answer older than this (by the provider's own timestamp) is not shown. */
export const MAX_AGE_SECONDS = 2 * 60 * 60;

export interface Weather {
  scene: SceneId;
  isDay: boolean;
  /** Degrees Celsius, rounded. */
  temperature: number;
  /** Chance of precipitation this hour, 0 to 100, or null when the provider did not say. */
  rainChance: number | null;
  /** Sunrise and sunset for yesterday, today and tomorrow, when the provider gave them. */
  periods: SolarPeriod[];
  /** When the provider measured it, in Unix seconds. */
  observedAt: number;
  /** Strong wind now. Missing in caches written before it was asked for, which means calm. */
  windy?: boolean;
}

type Json = Record<string, unknown>;
const object = (value: unknown): Json =>
  typeof value === 'object' && value !== null ? (value as Json) : {};
const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function rainChance(hourly: Json, now: number): number | null {
  const times = hourly['time'];
  const chances = hourly['precipitation_probability'];
  if (!Array.isArray(times) || !Array.isArray(chances)) return null;
  const index = times.findIndex((time) => finite(time) && time <= now && now < time + 3600);
  const chance = index >= 0 ? chances[index] : undefined;
  return finite(chance) && chance >= 0 && chance <= 100 ? Math.round(chance) : null;
}

function solarPeriods(daily: Json): SolarPeriod[] {
  const rises = daily['sunrise'];
  const sets = daily['sunset'];
  if (!Array.isArray(rises) || !Array.isArray(sets)) return [];
  const periods: SolarPeriod[] = [];
  rises.forEach((sunrise: unknown, index) => {
    const sunset = sets[index];
    if (finite(sunrise) && finite(sunset) && sunrise < sunset) periods.push({ sunrise, sunset });
  });
  return periods;
}

/** Validates a forecast answer. Throws when it is missing, malformed, has an unknown code or is out of date. */
export function parseForecast(data: unknown, nowMs: number): Weather {
  const root = object(data);
  const current = object(root['current']);
  const { time, is_day: isDay, temperature_2m: temperature } = current;
  if (
    !finite(time) ||
    (isDay !== 0 && isDay !== 1) ||
    !finite(temperature) ||
    Math.abs(nowMs / 1000 - time) > MAX_AGE_SECONDS
  ) {
    throw new Error('Weather data is missing or out of date');
  }
  return {
    scene: sceneForCode(current['weather_code']),
    isDay: isDay === 1,
    temperature: Math.round(temperature),
    rainChance: rainChance(object(root['hourly']), nowMs / 1000),
    periods: solarPeriods(object(root['daily'])),
    observedAt: time,
    windy: finite(current['wind_speed_10m']) && current['wind_speed_10m'] >= WINDY_KMH,
  };
}

export async function fetchWeather(place: Place, signal?: AbortSignal): Promise<Weather> {
  const query = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    current: 'weather_code,is_day,temperature_2m,wind_speed_10m',
    daily: 'sunrise,sunset',
    hourly: 'precipitation_probability',
    timeformat: 'unixtime',
    timezone: 'auto',
    past_days: '1',
    forecast_days: '2',
  });
  return parseForecast(await getJson(`${FORECAST_URL}?${query}`, signal), Date.now());
}

export function parseCities(data: unknown): Place[] {
  const results = object(data)['results'];
  if (results === undefined) return [];
  if (!Array.isArray(results)) throw new Error('Invalid city search answer');
  return results.map((entry: unknown) => {
    const city = object(entry);
    return parsePlace({
      name: placeName(city['name'], city['admin1'], city['country']),
      latitude: city['latitude'],
      longitude: city['longitude'],
      source: 'chosen',
    });
  });
}

/** Up to five matches for the name typed; only that text is sent. */
export async function searchCities(name: string, signal?: AbortSignal): Promise<Place[]> {
  const query = new URLSearchParams({ name, count: '5', language: 'en', format: 'json' });
  return parseCities(await getJson(`${GEOCODING_URL}?${query}`, signal));
}
