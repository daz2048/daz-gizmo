import { i18n } from '../../i18n/index.ts';

export type ThemePreference = 'light' | 'dark' | 'auto';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_KEY = 'julia-studyfox.theme';
/** `label` is looked up when read, so it follows the active language. */
export const THEME_PREFERENCES: readonly { value: ThemePreference; readonly label: string }[] = [
  {
    value: 'light',
    get label() {
      return i18n.t('settings:theme.light');
    },
  },
  {
    value: 'dark',
    get label() {
      return i18n.t('settings:theme.dark');
    },
  },
  {
    value: 'auto',
    get label() {
      return i18n.t('settings:theme.auto');
    },
  },
];
/** The default is the light look; a device that prefers dark only matters once "Match my device" is chosen. */
export const DEFAULT_THEME: ThemePreference = 'light';

const isPreference = (value: unknown): value is ThemePreference =>
  value === 'light' || value === 'dark' || value === 'auto';

export function readThemePreference(
  storage: Pick<Storage, 'getItem'> | undefined,
): ThemePreference {
  try {
    const raw = storage?.getItem(THEME_KEY);
    return isPreference(raw) ? raw : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function writeThemePreference(
  storage: Pick<Storage, 'setItem'> | undefined,
  preference: ThemePreference,
): void {
  try {
    storage?.setItem(THEME_KEY, preference);
  } catch {
    // Private browsing can refuse storage; the choice then lasts until the tab closes.
  }
}

export const resolveTheme = (preference: ThemePreference, deviceIsDark: boolean): ResolvedTheme =>
  preference === 'auto' ? (deviceIsDark ? 'dark' : 'light') : preference;

const DARK_QUERY = '(prefers-color-scheme: dark)';

export const deviceIsDark = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches;

/** The browser's address bar and the installed app's status bar follow the chosen theme (slate-950 and white). */
const THEME_COLORS: Record<ResolvedTheme, string> = { light: '#ffffff', dark: '#020617' };

/** Puts the resolved theme on `<html data-theme>`, which the CSS and Tailwind's `dark:` variant read. */
export function applyTheme(
  preference: ThemePreference,
  root: HTMLElement = document.documentElement,
) {
  const resolved = resolveTheme(preference, deviceIsDark());
  root.dataset['theme'] = resolved;
  root.style.colorScheme = resolved;
  root.ownerDocument
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', THEME_COLORS[resolved]);
  return resolved;
}

/** Re-applies "Match my device" when the device switches between light and dark. Returns the unsubscribe. */
export function watchDevice(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}
