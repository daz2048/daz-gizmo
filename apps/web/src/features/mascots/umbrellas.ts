import type { SceneId } from '../scenery/sky.ts';

export type UmbrellaId = 'classic' | 'polka-dot' | 'sunshine' | 'pond' | 'rainbow' | 'starry-night';
/** What the mascot holds when it rains; `none` puts the umbrella away. */
export type UmbrellaChoice = UmbrellaId | 'none';

export interface Umbrella {
  id: UmbrellaId;
  /** Canopy panel colours, repeated around the six panels. */
  panels: readonly string[];
  /** The outline and ribs. */
  trim: string;
  pattern?: 'dots' | 'stars';
}

export const UMBRELLAS: readonly Umbrella[] = [
  // Drawn in the palette's own accent, so it suits every palette.
  {
    id: 'classic',
    panels: ['var(--color-indigo-500)', 'var(--color-indigo-300)'],
    trim: 'var(--color-indigo-800)',
  },
  { id: 'polka-dot', panels: ['#e5484d'], trim: '#8f1d22', pattern: 'dots' },
  { id: 'sunshine', panels: ['#ffc53d', '#ff8b3e'], trim: '#a35200' },
  { id: 'pond', panels: ['#5fb760', '#9ad46f'], trim: '#2c6b3a' },
  {
    id: 'rainbow',
    panels: ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#8b5cf6'],
    trim: '#4a3a6b',
  },
  { id: 'starry-night', panels: ['#22305e', '#2f4180'], trim: '#0f1733', pattern: 'stars' },
];

export const DEFAULT_UMBRELLA: UmbrellaId = 'classic';
export const UMBRELLA_CHOICES: readonly UmbrellaChoice[] = [...UMBRELLAS.map((u) => u.id), 'none'];

export const findUmbrella = (id: UmbrellaId): Umbrella =>
  UMBRELLAS.find((u) => u.id === id) ?? (UMBRELLAS[0] as Umbrella);

export const isRainyScene = (scene: SceneId | undefined) => scene === 'rain' || scene === 'storm';

/**
 * Whether the mascot needs its umbrella. `scenery`: the Scenery background is raining, so the umbrella is enough.
 * `cloud`: another background, but live weather says it is raining, so the umbrella brings its own little rain cloud.
 */
export type Shelter = 'scenery' | 'cloud';

export function shelterFor({
  scenery,
  sceneryScene,
  liveScene,
}: {
  /** Whether the Scenery background is showing. */
  scenery: boolean;
  /** The scene that background draws. */
  sceneryScene: SceneId;
  /** The scene from fresh live weather, if any. */
  liveScene: SceneId | undefined;
}): Shelter | undefined {
  if (scenery) return isRainyScene(sceneryScene) ? 'scenery' : undefined;
  return isRainyScene(liveScene) ? 'cloud' : undefined;
}
