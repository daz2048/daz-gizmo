import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  APPEARANCE_KEY,
  DEFAULT_APPEARANCE,
  applyAppearance,
  parseAppearance,
  readAppearance,
} from '../src/features/appearance/appearance.ts';
import { AppearanceProvider } from '../src/features/appearance/AppearanceContext.tsx';
import { BackgroundPicker, PalettePicker } from '../src/features/appearance/AppearancePickers.tsx';
import { PALETTES, palettesFor } from '../src/features/appearance/palettes.ts';
import { ThemeProvider } from '../src/features/theme/ThemeContext.tsx';
import { THEME_KEY } from '../src/features/theme/theme.ts';

afterEach(() => {
  localStorage.clear();
  for (const name of ['theme', 'palette', 'background'])
    delete document.documentElement.dataset[name];
  document.head.querySelector('meta[name="theme-color"]')?.remove();
  vi.unstubAllGlobals();
});

function renderPickers() {
  return render(
    <ThemeProvider>
      <AppearanceProvider>
        <PalettePicker />
        <BackgroundPicker />
      </AppearanceProvider>
    </ThemeProvider>,
  );
}

describe('appearance storage', () => {
  it('starts with the default look and survives corrupt or foreign data', () => {
    expect(readAppearance(localStorage)).toEqual(DEFAULT_APPEARANCE);
    localStorage.setItem(APPEARANCE_KEY, '{not json');
    expect(readAppearance(localStorage)).toEqual(DEFAULT_APPEARANCE);
    expect(
      readAppearance({
        getItem: () => {
          throw new Error('blocked');
        },
      }),
    ).toEqual(DEFAULT_APPEARANCE);
  });

  it('keeps valid fields and resets the rest, including a palette of the wrong mode', () => {
    expect(
      parseAppearance({
        lightPalette: 'mint',
        darkPalette: 'cream',
        background: 'neon',
        umbrella: 'paper',
      }),
    ).toEqual({ ...DEFAULT_APPEARANCE, lightPalette: 'mint' });
  });

  it('starts with Scenery and live weather, and keeps live weather off only where it was turned off', () => {
    expect(DEFAULT_APPEARANCE).toMatchObject({ background: 'scenery', liveWeather: true });
    // Version 1 saved `liveWeather: false` even when it was never chosen; a remembered place means it was turned off.
    const old = { version: 1, background: 'plain', liveWeather: false };
    expect(parseAppearance(old)).toMatchObject({ background: 'plain', liveWeather: true });
    expect(parseAppearance(old, true).liveWeather).toBe(false);
    expect(parseAppearance({ version: 2, liveWeather: false }).liveWeather).toBe(false);

    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(old));
    expect(readAppearance(localStorage).liveWeather).toBe(true);
    localStorage.setItem('julia-studyfox.weather', '{}');
    expect(readAppearance(localStorage).liveWeather).toBe(false);
  });
});

describe('palette CSS', () => {
  it('has a block for every palette except the two defaults', () => {
    const css = readFileSync(join(__dirname, '../src/styles/palettes.css'), 'utf8');
    for (const { id } of PALETTES) {
      const defaults =
        id === DEFAULT_APPEARANCE.lightPalette || id === DEFAULT_APPEARANCE.darkPalette;
      expect(css.includes(`html[data-palette='${id}']`), id).toBe(!defaults);
    }
  });

  it('offers four free palettes and two gem palettes for each look', () => {
    expect(palettesFor('light')).toHaveLength(6);
    expect(palettesFor('dark')).toHaveLength(6);
  });
});

describe('applyAppearance', () => {
  it('writes palette and background to <html> and the palette colour to theme-color', () => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
    const appearance = {
      ...DEFAULT_APPEARANCE,
      darkPalette: 'plum' as const,
      background: 'gradient' as const,
    };
    applyAppearance(appearance, 'dark');
    expect(document.documentElement.dataset['palette']).toBe('plum');
    expect(document.documentElement.dataset['background']).toBe('gradient');
    expect(meta.content).toBe('#14031a');
    applyAppearance(appearance, 'light');
    expect(document.documentElement.dataset['palette']).toBe('studyfox');
    expect(meta.content).toBe('#ffffff');
  });
});

describe('appearance controls', () => {
  it('applies a choice at once and remembers it', () => {
    renderPickers();
    expect(document.documentElement.dataset['palette']).toBe('studyfox');
    fireEvent.click(screen.getByRole('radio', { name: 'Mint' }));
    expect(document.documentElement.dataset['palette']).toBe('mint');
    fireEvent.click(screen.getByRole('radio', { name: 'Soft gradient' }));
    expect(document.documentElement.dataset['background']).toBe('gradient');
    expect(JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? '{}')).toMatchObject({
      lightPalette: 'mint',
      background: 'gradient',
    });
  });

  it('shows the dark palette when the theme is dark, and keeps the light choice for later', () => {
    localStorage.setItem(THEME_KEY, 'dark');
    renderPickers();
    expect(document.documentElement.dataset['palette']).toBe('slate');
    fireEvent.click(screen.getByRole('radio', { name: 'Forest' }));
    expect(document.documentElement.dataset['palette']).toBe('forest');
    expect(JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? '{}')).toMatchObject({
      lightPalette: 'studyfox',
      darkPalette: 'forest',
    });
  });
});
