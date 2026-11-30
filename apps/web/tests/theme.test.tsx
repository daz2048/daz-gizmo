import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../src/features/theme/ThemeContext.tsx';
import { ThemePicker, ThemeToggle } from '../src/features/theme/ThemePicker.tsx';
import {
  DEFAULT_THEME,
  THEME_KEY,
  applyTheme,
  readThemePreference,
  resolveTheme,
} from '../src/features/theme/theme.ts';

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset['theme'];
  vi.unstubAllGlobals();
});

function stubDevice(dark: boolean) {
  const listeners = new Set<() => void>();
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: dark,
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    })),
  );
  return {
    flip(next: boolean) {
      vi.stubGlobal(
        'matchMedia',
        vi.fn(() => ({
          matches: next,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        })),
      );
      for (const fn of listeners) fn();
    },
  };
}

describe('theme preference', () => {
  it('defaults to the light look', () => {
    expect(DEFAULT_THEME).toBe('light');
    expect(readThemePreference(localStorage)).toBe('light');
  });

  it('ignores a stored value it does not know, or storage that throws', () => {
    localStorage.setItem(THEME_KEY, 'neon');
    expect(readThemePreference(localStorage)).toBe('light');
    expect(
      readThemePreference({
        getItem: () => {
          throw new Error('blocked');
        },
      }),
    ).toBe('light');
  });

  it('resolves "auto" from the device and nothing else', () => {
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('writes the resolved theme to <html>', () => {
    stubDevice(true);
    expect(applyTheme('auto')).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(applyTheme('light')).toBe('light');
    expect(document.documentElement.dataset['theme']).toBe('light');
  });

  it('keeps the browser theme-color in step with the theme', () => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = '#ffffff';
    document.head.append(meta);
    stubDevice(false);
    applyTheme('dark');
    expect(meta.content).toBe('#020617');
    applyTheme('light');
    expect(meta.content).toBe('#ffffff');
    meta.remove();
  });
});

describe('theme controls', () => {
  it('starts light even when the device prefers dark', () => {
    stubDevice(true);
    render(
      <ThemeProvider>
        <ThemePicker />
      </ThemeProvider>,
    );
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect((screen.getByRole('radio', { name: 'Light' }) as HTMLInputElement).checked).toBe(true);
  });

  it('remembers a choice and follows the device once "Match my device" is picked', () => {
    const device = stubDevice(false);
    render(
      <ThemeProvider>
        <ThemePicker />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');

    fireEvent.click(screen.getByRole('radio', { name: 'Match my device' }));
    expect(document.documentElement.dataset['theme']).toBe('light');
    act(() => device.flip(true));
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('the top bar button steps light, dark, device, light', () => {
    stubDevice(false);
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );
    const button = () => screen.getByTestId('theme-toggle');
    expect(button().getAttribute('aria-label')).toBe('Theme: Light. Switch to Dark');
    fireEvent.click(button());
    expect(button().getAttribute('aria-label')).toBe('Theme: Dark. Switch to Match my device');
    fireEvent.click(button());
    expect(button().getAttribute('aria-label')).toBe('Theme: Match my device. Switch to Light');
    fireEvent.click(button());
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
  });
});
