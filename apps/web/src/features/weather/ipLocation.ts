import { getJson } from './http.ts';
import { parsePlace, placeName, type Place } from './place.ts';

const IP_URL = 'https://ipwho.is/?fields=success,message,city,country,latitude,longitude';

export function parseIpLocation(data: unknown): Place {
  const answer = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  if (answer['success'] !== true || typeof answer['city'] !== 'string' || !answer['city'].trim()) {
    throw new Error('Approximate location unavailable');
  }
  return parsePlace({
    name: placeName(answer['city'], answer['country']),
    latitude: answer['latitude'],
    longitude: answer['longitude'],
    source: 'estimated',
  });
}

/** One request that reveals the IP address to ipwho.is; made only after the person chose "Use my approximate location". */
export async function estimateLocation(signal?: AbortSignal): Promise<Place> {
  return parseIpLocation(await getJson(IP_URL, signal));
}
