import { SCENES, TIMES_OF_DAY, type SceneId, type TimeOfDay } from '../scenery/sky.ts';
import type { ResolvedTheme } from '../theme/theme.ts';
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
  version: 1;
  lightPalette: LightPalette;
  darkPalette: DarkPalette;
  background: Background;
  /** The scene and time of day shown by the "Scenery" background. */
  scene: SceneId;
  time: TimeOfDay;
  /** Unset until chosen: the scenery then moves unless the device asks for reduced motion. */
  animations?: boolean;
  /** Pause the moving scenery on study pages so it never competes with a question. */
  calmWhileStudying: boolean;
  /** Show the weather where the person is (ADR 0008). Off until switched on, and the only thing that makes network requests. */
  liveWeather: boolean;
}

export const APPEARANCE_KEY = 'julia-studyfox.appearance';

export const DEFAULT_APPEARANCE: Appearance = {
  version: 1,
  lightPalette: DEFAULT_LIGHT_PALETTE,
  darkPalette: DEFAULT_DARK_PALETTE,
  background: 'plain',
  scene: 'clear',
  time: 'live',
  calmWhileStudying: true,
  liveWeather: false,
};

const paletteOf = (value: unknown, mode: ResolvedTheme, fallback: PaletteId): PaletteId => {
  const palette = PALETTES.find((candidate) => candidate.id === value && candidate.mode === mode);
  return palette ? palette.id : fallback;
};

/** Keeps every field that is valid and resets the rest, so a stale or hand-edited value never breaks the app. */
export function parseAppearance(raw: unknown): Appearance {
  const value = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    version: 1,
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
    ...(typeof value['animations'] === 'boolean' ? { animations: value['animations'] } : {}),
    calmWhileStudying:
      typeof value['calmWhileStudying'] === 'boolean'
        ? value['calmWhileStudying']
        : DEFAULT_APPEARANCE.calmWhileStudying,
    liveWeather: value['liveWeather'] === true,
  };
}

export function readAppearance(storage: Pick<Storage, 'getItem'> | undefined): Appearance {
  try {
    const raw = storage?.getItem(APPEARANCE_KEY);
    return parseAppearance(raw ? JSON.parse(raw) : undefined);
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
