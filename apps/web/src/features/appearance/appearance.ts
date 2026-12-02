import { DEFAULT_UMBRELLA, UMBRELLA_CHOICES, type UmbrellaChoice } from '../mascots/umbrellas.ts';
import { SCENES, TIMES_OF_DAY, type SceneId, type TimeOfDay } from '../scenery/sky.ts';
import type { ResolvedTheme } from '../theme/theme.ts';
import { WEATHER_KEY } from '../weather/weatherStore.ts';
import {
  DEFAULT_DARK_PALETTE,
  DEFAULT_LIGHT_PALETTE,
  PALETTES,
  findPalette,
  type DarkPalette,
  type LightPalette,
  type PaletteId,
} from './palettes.ts';

export type Background = 'plain' | 'gradient' | 'scenery';
export const BACKGROUNDS: readonly Background[] = ['plain', 'gradient', 'scenery'];

/**
 * Looks of the app that are not the light/dark choice itself. A device preference kept in `localStorage`, never in
 * the backup (a restore must not change how this device looks). The mode keeps its own key, see `features/theme`.
 */
export interface Appearance {
  /** 2: live weather and the Scenery background became the defaults. */
  version: 2;
  lightPalette: LightPalette;
  darkPalette: DarkPalette;
  background: Background;
  /** The scene and time of day shown by the "Scenery" background. */
  scene: SceneId;
  time: TimeOfDay;
  /** Blow the hand-picked scene about; live weather decides this itself. */
  windy: boolean;
  /** Unset until chosen: the scenery then moves unless the device asks for reduced motion. */
  animations?: boolean;
  /** Pause the moving scenery on study pages so it never competes with a question. */
  calmWhileStudying: boolean;
  /** Show the weather where the person is (ADR 0008). On by default, and the only thing that makes network requests. */
  liveWeather: boolean;
  /** The umbrella the mascot holds when it rains; some cost gems (`features/gems/cosmetics.ts`). */
  umbrella: UmbrellaChoice;
}

export const APPEARANCE_KEY = 'julia-studyfox.appearance';

export const DEFAULT_APPEARANCE: Appearance = {
  version: 2,
  lightPalette: DEFAULT_LIGHT_PALETTE,
  darkPalette: DEFAULT_DARK_PALETTE,
  background: 'scenery',
  scene: 'clear',
  time: 'live',
  windy: false,
  calmWhileStudying: true,
  liveWeather: true,
  umbrella: DEFAULT_UMBRELLA,
};

const paletteOf = (value: unknown, mode: ResolvedTheme, fallback: PaletteId): PaletteId => {
  const palette = PALETTES.find((candidate) => candidate.id === value && candidate.mode === mode);
  return palette ? palette.id : fallback;
};

/**
 * Before version 2 live weather was off until switched on, and every saved appearance carried `liveWeather: false`.
 * That only means "never chosen" when no place is remembered: turning it off keeps the place, so it stays off.
 */
function liveWeatherOf(value: Record<string, unknown>, rememberedPlace: boolean): boolean {
  const stored = value['liveWeather'];
  if (typeof stored !== 'boolean') return DEFAULT_APPEARANCE.liveWeather;
  if (value['version'] !== 2 && !stored && !rememberedPlace) return DEFAULT_APPEARANCE.liveWeather;
  return stored;
}

/** Keeps every field that is valid and resets the rest, so a stale or hand-edited value never breaks the app. */
export function parseAppearance(raw: unknown, rememberedPlace = false): Appearance {
  const value = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    version: 2,
    lightPalette: paletteOf(
      value['lightPalette'],
      'light',
      DEFAULT_APPEARANCE.lightPalette,
    ) as LightPalette,
    darkPalette: paletteOf(
      value['darkPalette'],
      'dark',
      DEFAULT_APPEARANCE.darkPalette,
    ) as DarkPalette,
    background: BACKGROUNDS.find((b) => b === value['background']) ?? DEFAULT_APPEARANCE.background,
    scene: SCENES.find((id) => id === value['scene']) ?? DEFAULT_APPEARANCE.scene,
    time: TIMES_OF_DAY.find((id) => id === value['time']) ?? DEFAULT_APPEARANCE.time,
    windy: value['windy'] === true,
    ...(typeof value['animations'] === 'boolean' ? { animations: value['animations'] } : {}),
    calmWhileStudying:
      typeof value['calmWhileStudying'] === 'boolean'
        ? value['calmWhileStudying']
        : DEFAULT_APPEARANCE.calmWhileStudying,
    liveWeather: liveWeatherOf(value, rememberedPlace),
    umbrella: UMBRELLA_CHOICES.find((u) => u === value['umbrella']) ?? DEFAULT_APPEARANCE.umbrella,
  };
}

export function readAppearance(storage: Pick<Storage, 'getItem'> | undefined): Appearance {
  try {
    const raw = storage?.getItem(APPEARANCE_KEY);
    const rememberedPlace = (storage?.getItem(WEATHER_KEY) ?? null) !== null;
    return parseAppearance(raw ? JSON.parse(raw) : undefined, rememberedPlace);
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function writeAppearance(
  storage: Pick<Storage, 'setItem'> | undefined,
  appearance: Appearance,
): void {
  try {
    storage?.setItem(APPEARANCE_KEY, JSON.stringify(appearance));
  } catch {
    // Private browsing can refuse storage; the choice then lasts until the tab closes.
  }
}

export const activePalette = (appearance: Appearance, resolved: ResolvedTheme): PaletteId =>
  resolved === 'dark' ? appearance.darkPalette : appearance.lightPalette;

/** Puts the palette and background on `<html>`, where `styles/palettes.css` and `index.css` read them. */
export function applyAppearance(
  appearance: Appearance,
  resolved: ResolvedTheme,
  root: HTMLElement = document.documentElement,
) {
  const palette = findPalette(activePalette(appearance, resolved));
  root.dataset['palette'] = palette.id;
  root.dataset['background'] = appearance.background;
  root.ownerDocument
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', palette.themeColor);
}
