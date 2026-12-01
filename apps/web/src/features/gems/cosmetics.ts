import type { PaletteId } from '../appearance/palettes.ts';

export interface Cosmetic {
  /** Also the ledger `item` that records owning it. */
  id: `palette:${PaletteId}`;
  palette: PaletteId;
  price: number;
}

/** Looks you can buy with gems. Only new looks: nothing that was free before is locked. */
export const COSMETICS: readonly Cosmetic[] = [
  { id: 'palette:sunset', palette: 'sunset', price: 400 },
  { id: 'palette:lavender', palette: 'lavender', price: 400 },
  { id: 'palette:aurora', palette: 'aurora', price: 600 },
  { id: 'palette:ember', palette: 'ember', price: 600 },
];

export const findCosmetic = (id: string) => COSMETICS.find((c) => c.id === id);

/** The cosmetic that unlocks a palette, or `undefined` for a free palette. */
export const paletteCosmetic = (palette: PaletteId) => COSMETICS.find((c) => c.palette === palette);

export const isPaletteLocked = (palette: PaletteId, owned: ReadonlySet<string>) => {
  const cosmetic = paletteCosmetic(palette);
  return cosmetic !== undefined && !owned.has(cosmetic.id);
};
