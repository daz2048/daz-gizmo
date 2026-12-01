import type { ResolvedTheme } from '../theme/theme.ts';

export type LightPalette = 'studyfox' | 'cream' | 'mint' | 'sky' | 'sunset' | 'lavender';
export type DarkPalette = 'slate' | 'midnight' | 'forest' | 'plum' | 'aurora' | 'ember';
export type PaletteId = LightPalette | DarkPalette;

export interface Palette {
  id: PaletteId;
  mode: ResolvedTheme;
  /** Page colour, surface colour and accent, for the swatch. They mirror `styles/palettes.css`. */
  swatch: readonly [page: string, surface: string, accent: string];
  /** Colour of the browser's address bar and the installed app's status bar. */
  themeColor: string;
}

export const PALETTES: readonly Palette[] = [
  {
    id: 'studyfox',
    mode: 'light',
    swatch: ['oklch(98.4% 0.003 248)', 'oklch(100% 0 0)', 'oklch(58.5% 0.233 277)'],
    themeColor: '#ffffff',
  },
  {
    id: 'cream',
    mode: 'light',
    swatch: ['oklch(96.8% 0.015 75)', 'oklch(99.2% 0.012 85)', 'oklch(58.5% 0.175 55)'],
    themeColor: '#fffcf5',
  },
  {
    id: 'mint',
    mode: 'light',
    swatch: ['oklch(96.8% 0.017 165)', 'oklch(99.2% 0.01 165)', 'oklch(58.5% 0.163 165)'],
    themeColor: '#f8fdfa',
  },
  {
    id: 'sky',
    mode: 'light',
    swatch: ['oklch(96.8% 0.018 225)', 'oklch(99.2% 0.01 235)', 'oklch(58.5% 0.186 235)'],
    themeColor: '#f6fbff',
  },
  {
    id: 'slate',
    mode: 'dark',
    swatch: ['oklch(12.9% 0.042 265)', 'oklch(20.8% 0.042 266)', 'oklch(58.5% 0.233 277)'],
    themeColor: '#020617',
  },
  {
    id: 'midnight',
    mode: 'dark',
    swatch: ['oklch(12.9% 0.055 285)', 'oklch(20.8% 0.055 285)', 'oklch(58.5% 0.175 225)'],
    themeColor: '#06051c',
  },
  {
    id: 'forest',
    mode: 'dark',
    swatch: ['oklch(12.9% 0.055 160)', 'oklch(20.8% 0.055 160)', 'oklch(58.5% 0.163 150)'],
    themeColor: '#021510',
  },
  {
    id: 'plum',
    mode: 'dark',
    swatch: ['oklch(12.9% 0.055 330)', 'oklch(20.8% 0.055 330)', 'oklch(58.5% 0.175 330)'],
    themeColor: '#14031a',
  },
  // Bought with gems (features/gems/cosmetics.ts); the picker locks them until owned.
  {
    id: 'sunset',
    mode: 'light',
    swatch: ['oklch(96.8% 0.017 40)', 'oklch(99.2% 0.01 40)', 'oklch(58.5% 0.163 30)'],
    themeColor: '#fff8f5',
  },
  {
    id: 'lavender',
    mode: 'light',
    swatch: ['oklch(96.8% 0.017 300)', 'oklch(99.2% 0.01 300)', 'oklch(58.5% 0.163 295)'],
    themeColor: '#fbf8ff',
  },
  {
    id: 'aurora',
    mode: 'dark',
    swatch: ['oklch(12.9% 0.055 200)', 'oklch(20.8% 0.055 200)', 'oklch(58.5% 0.163 175)'],
    themeColor: '#001417',
  },
  {
    id: 'ember',
    mode: 'dark',
    swatch: ['oklch(12.9% 0.055 30)', 'oklch(20.8% 0.055 30)', 'oklch(58.5% 0.163 40)'],
    themeColor: '#1a0705',
  },
];

export const DEFAULT_LIGHT_PALETTE: LightPalette = 'studyfox';
export const DEFAULT_DARK_PALETTE: DarkPalette = 'slate';

export const palettesFor = (mode: ResolvedTheme): readonly Palette[] =>
  PALETTES.filter((palette) => palette.mode === mode);

export const findPalette = (id: PaletteId): Palette => {
  const palette = PALETTES.find((candidate) => candidate.id === id);
  if (!palette) throw new Error(`Unknown palette ${id}`);
  return palette;
};
