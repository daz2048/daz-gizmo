export type PlaceSource = 'chosen' | 'estimated';

/** Where the weather is shown for. Coordinates are rounded to two decimals (about 1 km) before they are kept or sent. */
export interface Place {
  name: string;
  latitude: number;
  longitude: number;
  source: PlaceSource;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Throws on anything that is not a usable place, so a bad answer or stored value never reaches a request. */
export function parsePlace(value: unknown): Place {
  const place = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  const { name, latitude, longitude, source } = place;
  if (
    typeof name !== 'string' ||
    name.trim() === '' ||
    name.length > 160 ||
    typeof latitude !== 'number' ||
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    typeof longitude !== 'number' ||
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180 ||
    (source !== 'chosen' && source !== 'estimated')
  ) {
    throw new Error('Invalid place');
  }
  return { name: name.trim(), latitude: round2(latitude), longitude: round2(longitude), source };
}

export const placeKey = (place: Place): string => `${place.latitude},${place.longitude}`;

/** "Warsaw, Masovian, Poland": each part once, empty parts dropped. */
export const placeName = (...parts: unknown[]): string =>
  [
    ...new Set(parts.filter((part): part is string => typeof part === 'string' && part !== '')),
  ].join(', ');
