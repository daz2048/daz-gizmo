import type { PaletteId } from '../appearance/palettes.ts';

export type Cosmetic =
  | {
      kind: 'palette';
      /** Also the ledger `item` that records owning it. */
      id: `palette:${PaletteId}`;
      palette: PaletteId;
      price: number;
    }
  | {
      kind: 'mascot';
      id: `mascot:${string}`;
      /** The built-in mascot choice it unlocks, such as `builtin:owl`. */
      mascot: `builtin:${string}`;
      price: number;
    };

const palette = (id: PaletteId, price: number): Cosmetic => ({
  kind: 'palette',
  id: `palette:${id}`,
  palette: id,
  price,
});
const mascot = (slug: string, price: number): Cosmetic => ({
  kind: 'mascot',
  id: `mascot:${slug}`,
  mascot: `builtin:${slug}`,
  price,
});

/**
 * Looks you can buy with gems. Mascots not listed stay free; a locked mascot someone was already using is granted
 * to them once (`settleLockedMascot`), so nobody loses the look they had.
 */
export const COSMETICS: readonly Cosmetic[] = [
  palette('sunset', 400),
  palette('lavender', 400),
  palette('aurora', 600),
  palette('ember', 600),
  mascot('rocket-bunny', 400),
  mascot('cloud', 400),
  mascot('cactus', 400),
  mascot('midnight-shiba', 400),
  mascot('professor-fox', 400),
  mascot('beanie-penguin', 400),
  mascot('christmas-penguin', 600),
  mascot('easter-chick', 600),
  mascot('halloween-ghost', 600),
  // Busy-day mascots act out a whole routine; Studyfox's day stays free as the default.
  mascot('penguin-day', 800),
  mascot('round-fox-day', 800),
  mascot('round-penguin-day', 800),
  mascot('red-fox-day', 800),
];

export const findCosmetic = (id: string) => COSMETICS.find((c) => c.id === id);

/** The cosmetic that unlocks a palette, or `undefined` for a free palette. */
export const paletteCosmetic = (id: PaletteId) =>
  COSMETICS.find((c) => c.kind === 'palette' && c.palette === id);

/** The cosmetic that unlocks a mascot choice, or `undefined` for a free mascot or an upload. */
export const mascotCosmetic = (choice: string) =>
  COSMETICS.find((c) => c.kind === 'mascot' && c.mascot === choice);

export const isPaletteLocked = (id: PaletteId, owned: ReadonlySet<string>) => {
  const cosmetic = paletteCosmetic(id);
  return cosmetic !== undefined && !owned.has(cosmetic.id);
};

export const isMascotLocked = (choice: string, owned: ReadonlySet<string>) => {
  const cosmetic = mascotCosmetic(choice);
  return cosmetic !== undefined && !owned.has(cosmetic.id);
};
