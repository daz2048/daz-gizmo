import type { SceneId } from '../scenery/sky.ts';

const DRIZZLE = [51, 53, 55, 56, 57];
const RAIN = [61, 63, 66, 80, 81];
const HEAVY_RAIN = [65, 67, 82];
const SNOW = [71, 73, 75, 77, 85, 86];
const STORM = [95, 96, 99];

/** Maps a WMO weather code (as Open-Meteo reports it) to a scene. Throws on an unknown code: no weather beats the wrong weather. */
export function sceneForCode(code: unknown): SceneId {
  if (code === 0) return 'clear';
  if (code === 1 || code === 2) return 'partly-cloudy';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (typeof code === 'number') {
    if (DRIZZLE.includes(code)) return 'drizzle';
    if (RAIN.includes(code)) return 'rain';
    if (HEAVY_RAIN.includes(code)) return 'heavy-rain';
    if (SNOW.includes(code)) return 'snow';
    if (STORM.includes(code)) return 'storm';
  }
  throw new Error('Unrecognised weather code');
}

/** Wind at 10 m from this speed (km/h) blows the rain and the visitors about. */
export const WINDY_KMH = 25;
