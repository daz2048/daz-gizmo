import { DeviceIcon, MoonIcon, SunIcon } from '../../components/icons.tsx';
import { useTheme } from './ThemeContext.tsx';
import { THEME_PREFERENCES, type ThemePreference } from './theme.ts';

const ICONS = { light: SunIcon, dark: MoonIcon, auto: DeviceIcon } as const;

/** Settings control: one choice of Light, Dark or Match my device. */
export function ThemePicker() {
  const { preference, setPreference } = useTheme();
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium">Theme</legend>
      <div className="flex flex-wrap gap-2">
        {THEME_PREFERENCES.map(({ value, label }) => {
          const Icon = ICONS[value];
          const selected = preference === value;
          return (
            <label
              key={value}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-indigo-500 ${
                selected
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-100'
                  : 'border-slate-300 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800'
              }`}
            >
              <input
                type="radio"
                name="theme"
                className="sr-only"
                value={value}
                checked={selected}
                onChange={() => setPreference(value)}
              />
              <Icon size={18} />
              {label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const NEXT: Record<ThemePreference, ThemePreference> = {
  light: 'dark',
  dark: 'auto',
  auto: 'light',
};

/** Top bar control: one button that steps through the three choices. */
export function ThemeToggle() {
  const { preference, setPreference } = useTheme();
  const Icon = ICONS[preference];
  const label = THEME_PREFERENCES.find((p) => p.value === preference)?.label ?? preference;
  const next = THEME_PREFERENCES.find((p) => p.value === NEXT[preference])?.label ?? '';
  return (
    <button
      type="button"
      onClick={() => setPreference(NEXT[preference])}
      aria-label={`Theme: ${label}. Switch to ${next}`}
      title={`Theme: ${label}`}
      data-testid="theme-toggle"
      className="grid size-9 place-items-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      <Icon size={18} />
    </button>
  );
}
